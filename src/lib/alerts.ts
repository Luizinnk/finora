// Notificações inteligentes: poucas, úteis e configuráveis.
import type { DataSet, NotifyPrefs } from './types'
import { DEFAULT_NOTIFY } from './defaults'
import { addDays, addMonths, brl, diffDays, fmtDate, fmtMonth, parts, today as todayFn } from './format'
import { budgetRows, cardInvoices, detectRecurring, goalProgress } from './finance'
import { debtDues } from './debts'
import { cashflow } from './risk'
import { isPlanned } from './planned'

export interface Alert { id: string; kind: keyof NotifyPrefs; title: string; text: string; to: string; level: 'alta' | 'media' | 'info'; due?: string }

export function computeAlerts(data: DataSet, t = todayFn()): Alert[] {
  const prefs: NotifyPrefs = { ...DEFAULT_NOTIFY, ...data.profile.settings.notify }
  const out: Alert[] = []
  if (prefs.bills) {
    for (const x of data.transactions) {
      const planned = x.status === 'previsto' && isPlanned(x) // gasto programado (ex.: presente de Natal)
      if (x.type !== 'despesa' || x.status === 'pago' || (x.card_id && !planned)) continue
      const n = diffDays(t, x.date)
      if (n < -30 || n > (planned ? 7 : 3)) continue
      if (planned) {
        out.push({ id: `conta:${x.id}`, kind: 'bills', level: n < 0 ? 'alta' : 'media', to: '/programados', due: x.date,
          title: n < 0 ? `${x.description}: a data passou` : n === 0 ? `Hoje: ${x.description}` : n === 1 ? `Amanhã: ${x.description}` : `Em ${n} dias: ${x.description}`,
          text: `${brl(x.amount)} programado${n > 1 ? ' · dá tempo de se organizar' : ''}` })
        continue
      }
      out.push({ id: `conta:${x.id}`, kind: 'bills', level: n < 0 ? 'alta' : 'media', to: '/calendario', due: x.date,
        title: n < 0 ? `${x.description} está atrasada` : n === 0 ? `${x.description} vence hoje` : n === 1 ? `${x.description} vence amanhã` : `${x.description} vence em ${n} dias`, text: brl(x.amount) })
    }
    for (const c of data.cards) for (const inv of cardInvoices(c, data.transactions, t)) {
      if (inv.remaining <= 0) continue
      const n = diffDays(t, inv.due)
      if (n < -30 || n > 3) continue
      out.push({ id: `fatura:${c.id}:${inv.month}`, kind: 'bills', level: n < 0 ? 'alta' : 'media', to: '/contas', due: inv.due,
        title: n < 0 ? `Fatura do ${c.name} vencida` : n === 0 ? `Fatura do ${c.name} vence hoje` : n === 1 ? `Sua fatura do ${c.name} vence amanhã` : `Fatura do ${c.name} vence em ${n} dias`, text: brl(inv.remaining) })
    }
  }
  if (prefs.bills) for (const d of debtDues(data, addDays(t, 3), t)) {
    const n = diffDays(t, d.date), name = `Parcela ${d.debt.name}`
    out.push({ id: `divida:${d.debt.id}`, kind: 'bills', level: n < 0 ? 'alta' : 'media', to: '/dividas', due: d.date, text: brl(d.amount),
      title: n < 0 ? `${name} está atrasada` : n === 0 ? `${name} vence hoje` : n === 1 ? `${name} vence amanhã` : `${name} vence em ${n} dias` })
  }
  if (prefs.budget) {
    for (const r of budgetRows(data, t)) {
      if (!r.budget || r.pct < 0.8) continue
      out.push({ id: `orc:${r.cat.id}:${r.pct > 1 ? 'estourou' : '80'}:${t.slice(0, 7)}`, kind: 'budget', level: r.pct > 1 ? 'alta' : 'media', to: '/orcamentos',
        title: r.pct > 1 ? `${r.cat.name} passou do orçamento` : `Você atingiu ${Math.round(r.pct * 100)}% do orçamento de ${r.cat.name.toLowerCase()}`,
        text: `${brl(r.spent)} de ${brl(r.budget)}` })
    }
  }
  if (prefs.subscriptions) {
    for (const r of detectRecurring(data, t)) {
      if (!r.priceChanged || r.previous == null || r.amount <= r.previous || diffDays(r.last.date, t) > 35) continue
      out.push({ id: `assin:${r.key}:${r.amount}`, kind: 'subscriptions', level: 'media', to: '/assinaturas', title: `${r.name} ficou mais cara`, text: `${brl(r.previous)} → ${brl(r.amount)} por mês` })
    }
  }
  if (prefs.projection) {
    const f = cashflow(data, t, 30)
    if (f.negative) out.push({ id: `proj:${f.negative.date.slice(0, 7)}`, kind: 'projection', level: 'alta', to: '/prevencao', title: `Pode faltar dinheiro em ${fmtDate(f.negative.date).slice(0, 5)}`, text: `Faltam até ${brl(-f.min.balance)}. Veja o que fazer.` })
  }
  if (prefs.goals) {
    for (const g of data.goals) {
      if (g.archived) continue
      const gp = goalProgress(g, data.allocations, t)
      if (!gp.done && gp.pct >= 0.9) out.push({ id: `meta:${g.id}:90`, kind: 'goals', level: 'info', to: '/metas', title: `Você está perto de atingir “${g.name}”`, text: `Faltam ${brl(gp.left)}` })
    }
  }
  if (prefs.reports && parts(t).d <= 3 && data.transactions.some((x) => x.date.startsWith(addMonths(t, -1).slice(0, 7)))) {
    out.push({ id: `rel:${addMonths(t, -1).slice(0, 7)}`, kind: 'reports', level: 'info', to: '/relatorios', title: 'Seu relatório financeiro mensal está disponível', text: fmtMonth(addMonths(t, -1)) })
  }
  const rank = { alta: 0, media: 1, info: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

const LOG = 'finora:notificados'
/** Notificação do sistema quando o app está aberto (no máximo 2 por vez, sem repetir no dia). */
export async function notifySystem(alerts: Alert[], enabled: boolean) {
  if (!enabled || !('Notification' in window) || Notification.permission !== 'granted') return
  const t = todayFn()
  let log: Record<string, string> = {}
  try { log = JSON.parse(localStorage.getItem(LOG) || '{}') } catch { log = {} }
  const fresh = alerts.filter((a) => a.level !== 'info' && !log[a.id]).slice(0, 2)
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
  // com os lembretes do servidor (push) ativos neste aparelho, eles já avisam: não repete aqui
  if (reg && 'pushManager' in reg && await reg.pushManager.getSubscription().catch(() => null)) return
  for (const a of fresh) {
    try {
      if (reg) await reg.showNotification(a.title, { body: a.text, tag: a.id, icon: 'icon-192.png' })
      else new Notification(a.title, { body: a.text, tag: a.id })
      log[a.id] = t
    } catch { /* sem permissão */ }
  }
  const old = addDays(t, -60)
  for (const k of Object.keys(log)) if (log[k] < old) delete log[k]
  localStorage.setItem(LOG, JSON.stringify(log))
}
