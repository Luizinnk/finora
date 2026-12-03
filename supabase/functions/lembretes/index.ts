// FINORA · lembretes por notificação push (Web Push), mesmo com o app fechado.
//
// Como é chamada:
//  - pelo agendador do banco (pg_cron), todo dia às 9h de Brasília, com o header x-cron-secret;
//  - pelo app, com o login do usuário (Authorization: Bearer ...), para enviar uma notificação de teste.
//
// As regras de aviso são as mesmas do app (regras.js é gerado de src/lib/alerts.ts com `npm run lembretes`).
// Chaves: a pública fica no app; a privada e o segredo do agendador ficam no Vault do Supabase.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { computeAlerts, diffDays } from './regras.js'

const VAPID_PUBLIC = 'BBA1aRp9Jh_OqoFGGtH139Pon0CeH3j2QQnX08pBqOXFyTPbp7SVzevITwZyVbX2QFXXyeYSo-OTr_cbjJDYvuU'
const SUBJECT = 'https://luizinnk.github.io/finora/'
const APP = '/finora/'
const ORIGINS = ['https://luizinnk.github.io', 'http://localhost:5174']
const NUMERIC = ['opening_balance', 'limit_amount', 'target', 'amount', 'monthly_income', 'safety_margin_pct', 'amount_total', 'monthly_payment', 'interest_month']

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

async function segredo(nome: string): Promise<string> {
  const { data, error } = await admin.rpc('finora_segredo', { nome })
  if (error || !data) throw new Error(`segredo ${nome} indisponível`)
  return data as string
}

// deno-lint-ignore no-explicit-any
const fixNums = (row: any) => { for (const k of NUMERIC) if (k in row && row[k] != null) row[k] = Number(row[k]); return row }

async function carregar(userId: string) {
  const tabela = async (nome: string) => {
    const out: object[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from(nome).select('*').eq('user_id', userId).order('created_at').range(from, from + 999)
      if (error) throw new Error(`${nome}: ${error.message}`)
      out.push(...data.map(fixNums))
      if (data.length < 1000) break
    }
    return out
  }
  const [{ data: profile }, accounts, cards, categories, goals, allocations, transactions, budgets, debts] = await Promise.all([
    admin.from('profiles').select('*').eq('id', userId).maybeSingle(),
    tabela('accounts'), tabela('cards'), tabela('categories'), tabela('goals'), tabela('goal_allocations'), tabela('transactions'), tabela('budgets'), tabela('debts'),
  ])
  if (!profile) return null
  return {
    profile: fixNums(profile), accounts, cards, categories, goals, allocations, budgets, debts, rules: [],
    // deno-lint-ignore no-explicit-any
    transactions: (transactions as any[]).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

/** Chave de "já avisado". Contas, faturas e gastos programados avisam em etapas:
 *  uma semana antes (programados), alguns dias antes, na véspera, no dia e quando atrasam. */
// deno-lint-ignore no-explicit-any
function chave(a: any, t: string) {
  if (a.kind !== 'bills' || !a.due) return a.id
  const n = diffDays(t, a.due)
  const etapa = n < 0 ? 'atrasada' : n === 0 ? 'hoje' : n === 1 ? 'amanha' : n <= 3 ? 'breve' : 'semana'
  return `${a.id}:${a.due}:${etapa}`
}

interface Sub { id: string; endpoint: string; p256dh: string; auth: string }
interface Msg { title: string; body: string; url: string; tag: string }

async function enviar(subs: Sub[], msg: Msg, vapidPrivate: string) {
  const resultados: { status: number; host: string }[] = []
  for (const s of subs) {
    let status = 0
    try {
      const req = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
        vapidDetails: { subject: SUBJECT, publicKey: VAPID_PUBLIC, privateKey: vapidPrivate },
        TTL: 60 * 60 * 20, urgency: 'normal', topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined,
      })
      const res = await fetch(req.endpoint, { method: req.method, headers: req.headers, body: req.body })
      status = res.status
      await res.body?.cancel()
    } catch (e) {
      console.error('falha ao enviar', (e as Error).message)
    }
    if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id) // aparelho desinstalou/desativou
    else if (status >= 200 && status < 300) await admin.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('id', s.id)
    resultados.push({ status, host: new URL(s.endpoint).host })
  }
  return resultados
}

function montar(alertas: { title: string; text: string; to: string }[]): Msg {
  if (alertas.length === 1) {
    const a = alertas[0]
    return { title: a.title, body: a.text, url: `${APP}#${a.to}`, tag: 'finora-lembretes' }
  }
  const linhas = alertas.slice(0, 4).map((a) => `• ${a.title} (${a.text})`)
  if (alertas.length > 4) linhas.push(`e mais ${alertas.length - 4}`)
  return { title: `FINORA · ${alertas.length} lembretes`, body: linhas.join('\n'), url: `${APP}#${alertas[0].to}`, tag: 'finora-lembretes' }
}

async function lembrarUsuario(userId: string, subs: Sub[], vapidPrivate: string, t: string) {
  const data = await carregar(userId)
  if (!data) return { userId, enviados: 0, motivo: 'sem perfil' }
  const alertas = computeAlerts(data, t)
  if (!alertas.length) return { userId, enviados: 0 }
  const chaves = alertas.map((a: unknown) => chave(a, t))
  const { data: ja } = await admin.from('push_log').select('key').eq('user_id', userId).in('key', chaves)
  const avisadas = new Set((ja ?? []).map((r: { key: string }) => r.key))
  // deno-lint-ignore no-explicit-any
  const novos = alertas.filter((_: any, i: number) => !avisadas.has(chaves[i]))
  if (!novos.length) return { userId, enviados: 0 }
  const res = await enviar(subs, montar(novos), vapidPrivate)
  if (res.some((r) => r.status >= 200 && r.status < 300)) {
    const novasChaves = chaves.filter((k: string) => !avisadas.has(k))
    await admin.from('push_log').upsert(novasChaves.map((key: string) => ({ user_id: userId, key })), { onConflict: 'user_id,key', ignoreDuplicates: true })
  }
  return { userId, enviados: novos.length, res }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? ''
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ erro: 'use POST' }, 405)

  try {
    const body = await req.json().catch(() => ({}))
    const t = hojeSP()

    // 1) Agendador: lembra todo mundo que tem aparelho registrado
    const cron = req.headers.get('x-cron-secret')
    if (cron) {
      if (cron !== await segredo('finora_cron_secret')) return json({ erro: 'não autorizado' }, 401)
      const vapidPrivate = await segredo('finora_vapid_private')
      const { data: subs, error } = await admin.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth')
      if (error) throw error
      const porUsuario = new Map<string, Sub[]>()
      for (const s of subs ?? []) porUsuario.set(s.user_id, [...(porUsuario.get(s.user_id) ?? []), s])
      const resumo = []
      for (const [userId, lista] of porUsuario) {
        try { resumo.push(await lembrarUsuario(userId, lista, vapidPrivate, t)) } catch (e) { resumo.push({ userId, erro: (e as Error).message }) }
      }
      await admin.from('push_log').delete().lt('sent_at', new Date(Date.now() - 120 * 86400e3).toISOString())
      console.log('lembretes', t, JSON.stringify(resumo.map((r) => ({ ...r, userId: r.userId.slice(0, 8) }))))
      return json({ dia: t, usuarios: resumo.length })
    }

    // 2) Usuário logado: notificação de teste neste(s) aparelho(s)
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(token)
    if (ue || !u?.user) return json({ erro: 'faça login de novo' }, 401)
    if (body?.mode !== 'teste') return json({ erro: 'modo desconhecido' }, 400)
    const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', u.user.id)
    if (!subs?.length) return json({ erro: 'nenhum aparelho com lembretes ativos' }, 404)
    const res = await enviar(subs, {
      title: 'Lembretes do FINORA ativados ✓',
      body: 'Todo dia às 9h você recebe as contas e faturas que vencem (3 dias antes, na véspera e no dia), os gastos programados (7 dias antes) e avisos de orçamento e metas.',
      url: `${APP}#/configuracoes`, tag: 'finora-teste',
    }, await segredo('finora_vapid_private'))
    return json({ aparelhos: res })
  } catch (e) {
    console.error(e)
    return json({ erro: 'falha interna' }, 500)
  }
})
