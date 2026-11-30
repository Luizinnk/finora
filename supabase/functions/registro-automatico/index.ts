// FINORA · Registro automático: recebe movimentações capturadas no celular e cria no extrato.
//
// Quem chama: o app complementar Android (notificações dos bancos escolhidos) ou o Atalho do iPhone
// (automação "Transação" da Carteira). Autenticação: "Authorization: Bearer fin_..." — o código do
// aparelho criado em Minhas contas › Registro automático (só o hash fica guardado no banco).
//
// Privacidade: o texto da notificação, quando enviado, é lido aqui e DESCARTADO (nunca é gravado).
// Fica guardado só o resultado (banco, valor, sentido, estabelecimento) para evitar duplicidade.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { bankFrom, describe, findMatch, fingerprintKey, invoiceMonthFor, parseNotification, suggestCategory } from './nucleo.js'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const NUMERIC = ['opening_balance', 'limit_amount', 'amount']
// deno-lint-ignore no-explicit-any
const fix = (r: any) => { for (const k of NUMERIC) if (k in r && r[k] != null) r[k] = Number(r[k]); return r }
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('')
const norm = (s: string) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Data e hora em Brasília para um instante. */
function spDateTime(iso: string) {
  const d = new Date(iso)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}` }
}

interface Ev { text?: string; app?: string; amount?: number | string; direction?: string; merchant?: string; method?: string; card?: string; installments?: number; status?: string; occurred_at?: string; id?: string }
const METHODS = ['pix', 'debito', 'credito', 'dinheiro', 'boleto', 'transferencia', 'outro']

// deno-lint-ignore no-explicit-any
async function processOne(ev: Ev, device: any, ctx: any) {
  const userId = device.user_id
  // 1) entender o evento (texto é lido e descartado; dados prontos são validados)
  // deno-lint-ignore no-explicit-any
  let p: any
  if (ev.text) p = parseNotification(String(ev.text).slice(0, 600), ev.app ?? null)
  else {
    const amount = typeof ev.amount === 'number' ? ev.amount : Number(String(ev.amount ?? '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
    const status = ['confirmada', 'recusada', 'agendada', 'pendente'].includes(ev.status ?? '') ? ev.status : 'confirmada'
    const direction = ev.direction === 'entrada' ? 'entrada' : 'saida'
    const method = METHODS.includes(ev.method ?? '') ? ev.method : ev.card ? 'credito' : null
    p = {
      ok: amount > 0 && amount < 1e7 && status === 'confirmada', ignored: !(amount > 0) ? 'sem valor' : status !== 'confirmada' ? `status ${status}: não conta como pago` : undefined,
      bank: bankFrom(ev.app ?? null, `${ev.card ?? ''} ${ev.merchant ?? ''}`) ?? (ev.card ? String(ev.card).slice(0, 40) : null),
      amount: amount > 0 ? Math.round(amount * 100) / 100 : null, direction, kind: method === 'credito' ? 'compra_cartao' : direction === 'entrada' ? 'deposito' : 'pagamento',
      method, counterpart: ev.merchant ? String(ev.merchant).replace(/\s+/g, ' ').trim().slice(0, 80) : null,
      installments: ev.installments && ev.installments > 1 ? Math.min(48, Math.floor(ev.installments)) : null, status,
    }
  }
  const occurred = ev.occurred_at && !Number.isNaN(Date.parse(ev.occurred_at)) && Math.abs(Date.now() - Date.parse(ev.occurred_at)) < 40 * 86400e3 ? new Date(ev.occurred_at).toISOString() : new Date().toISOString()
  const key = ev.id ? `id:${String(ev.id).slice(0, 120)}` : fingerprintKey(p, occurred)
  const fingerprint = await sha(`${userId}|${key}`)
  const record = async (outcome: string, detail?: string, txId?: string) => {
    const { error } = await admin.from('notification_events').insert({
      user_id: userId, device_id: device.id, bank: p.bank, received_at: new Date().toISOString(), fingerprint, outcome, tx_id: txId ?? null, detail: detail?.slice(0, 300) ?? null,
      parsed: { amount: p.amount, direction: p.direction, kind: p.kind, method: p.method, counterpart: p.counterpart, installments: p.installments, status: p.status },
    })
    if (error?.code === '23505') return 'duplicada'
    if (error) throw error
    return outcome
  }

  // 2) já recebemos este mesmo evento? (fila offline reenviando, notificação repetida)
  const { data: seen } = await admin.from('notification_events').select('outcome, tx_id').eq('user_id', userId).eq('fingerprint', fingerprint).maybeSingle()
  if (seen) return { outcome: 'duplicada', tx_id: seen.tx_id, detail: 'Já recebido antes.' }
  if (!p.ok) return { outcome: await record('ignorada', p.ignored), detail: p.ignored }
  if (device.banks?.length && p.bank && !device.banks.includes(p.bank)) return { outcome: await record('ignorada', 'Banco não selecionado neste aparelho.'), detail: 'Banco não selecionado.' }

  // 3) onde aconteceu: cartão (crédito) ou conta do mesmo banco
  const { date, time } = spDateTime(occurred)
  const bankN = norm(p.bank ?? '')
  // deno-lint-ignore no-explicit-any
  const card = p.method === 'credito' ? ctx.cards.find((c: any) => !c.archived && ((ev.card && norm(c.name).includes(norm(ev.card))) || (bankN && norm(c.name).includes(bankN)))) ?? (ctx.cards.filter((c: any) => !c.archived).length === 1 ? ctx.cards.find((c: any) => !c.archived) : null) : null
  // deno-lint-ignore no-explicit-any
  const account = card ? null : ctx.accounts.find((a: any) => !a.archived && a.kind !== 'investimento' && bankN && norm(a.name).includes(bankN)) ?? null
  const isEstorno = p.kind === 'estorno'
  const type = p.direction === 'entrada' ? 'receita' : 'despesa'
  const description = describe(p).slice(0, 140)

  // 4) a mesma movimentação já está no extrato (você anotou, outro aparelho mandou, extrato importado)?
  const match = findMatch({ type, amount: p.amount, date, description, account_id: account?.id ?? null, card_id: card?.id ?? null, source: 'notificacao' }, ctx.recent, 1)
  if (match) return { outcome: await record('duplicada', 'Já estava no extrato.', match.id), tx_id: match.id, detail: 'Já estava no extrato.' }

  // 5) categoria e revisão
  const category = suggestCategory(description, type, ctx)
  const reasons: string[] = []
  if (!category) reasons.push('Categoria desconhecida')
  if (!card && !account) reasons.push(p.bank ? `Não achei uma conta do ${p.bank} cadastrada` : 'Banco não identificado')
  if (p.installments) reasons.push(`Compra parcelada em ${p.installments}x: confira se o valor é o total`)
  if (isEstorno && !card) reasons.push('Estorno: confira de qual compra é')
  const row = {
    user_id: userId, type, description, amount: p.amount, date, time, category_id: category,
    account_id: account?.id ?? null, card_id: card?.id ?? null, invoice_month: card ? invoiceMonthFor(card, date) : null,
    payment_method: card ? 'credito' : p.method ?? 'outro', status: 'pago', recurrence: 'nenhuma',
    source: device.kind === 'atalho_iphone' ? 'atalho' : 'notificacao', needs_review: reasons.length > 0, review_reason: reasons.join(' · ') || null,
    notes: p.installments ? `Parcelado em ${p.installments}x (informado pelo banco)` : null,
  }
  const { data: tx, error } = await admin.from('transactions').insert(row).select('id').single()
  if (error) throw error
  ctx.recent.push({ ...row, id: tx.id })
  return { outcome: await record(reasons.length ? 'revisao' : 'criada', reasons.join(' · ') || undefined, tx.id), tx_id: tx.id, detail: reasons.join(' · ') || 'Registrada.' }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, erro: 'use POST' }, 405)
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!/^fin_[a-f0-9]{48}$/.test(token)) return json({ ok: false, erro: 'código do aparelho inválido' }, 401)
  const { data: device } = await admin.from('automation_devices').select('*').eq('token_hash', await sha(token)).maybeSingle()
  if (!device) return json({ ok: false, erro: 'aparelho não encontrado (foi removido?)' }, 401)
  if (!device.enabled) return json({ ok: false, erro: 'registro automático pausado neste aparelho' }, 423)

  const since = new Date(Date.now() - 86400e3).toISOString()
  const { count } = await admin.from('notification_events').select('id', { count: 'exact', head: true }).eq('device_id', device.id).gte('received_at', since)
  if ((count ?? 0) > 300) return json({ ok: false, erro: 'limite diário de eventos atingido' }, 429)

  let body: Ev | { events: Ev[] }
  try { body = await req.json() } catch { return json({ ok: false, erro: 'corpo inválido (envie JSON)' }, 400) }
  const events = ('events' in body && Array.isArray(body.events) ? body.events : [body as Ev]).slice(0, 25)

  try {
    const uid = device.user_id
    const recentFrom = new Date(Date.now() - 45 * 86400e3).toISOString().slice(0, 10)
    const [accounts, cards, categories, rules, recent] = await Promise.all([
      admin.from('accounts').select('*').eq('user_id', uid), admin.from('cards').select('*').eq('user_id', uid),
      admin.from('categories').select('*').eq('user_id', uid), admin.from('category_rules').select('*').eq('user_id', uid),
      admin.from('transactions').select('id, type, amount, date, description, account_id, card_id, category_id, source, confirmed_by, external_id, installment_no, installment_total').eq('user_id', uid).gte('date', recentFrom).limit(5000),
    ])
    const ctx = { accounts: (accounts.data ?? []).map(fix), cards: cards.data ?? [], categories: categories.data ?? [], rules: rules.data ?? [], recent: (recent.data ?? []).map(fix), transactions: [] as unknown[] }
    ctx.transactions = ctx.recent
    const resultados = []
    for (const ev of events) {
      try { resultados.push(await processOne(ev, device, ctx)) } catch (e) {
        console.error(e)
        // registra a falha (aparece em "Status das automações"); o aparelho pode reenviar depois
        await admin.from('notification_events').insert({ user_id: uid, device_id: device.id, fingerprint: await sha(`${uid}|erro|${crypto.randomUUID()}`), outcome: 'erro', detail: 'Falha ao processar: o aparelho pode reenviar.' })
        resultados.push({ outcome: 'erro', detail: 'falha ao processar' })
      }
    }
    await admin.from('automation_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', device.id)
    return json({ ok: true, resultados })
  } catch (e) {
    console.error(e)
    return json({ ok: false, erro: 'falha interna' }, 500)
  }
})
