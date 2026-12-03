// "O que preciso saber hoje?": poucas frases simples, calculadas dos seus dados.
import type { DataSet } from './types'
import { addDays, brl, diffDays, plural, round2, today as todayFn } from './format'
import { debtDues } from './debts'
import { cardInvoices, categoryTrends, safeToSpend } from './finance'
import { isPlanned } from './planned'
import { reviewItems } from './review'

export interface Insight { tone: 'bom' | 'atencao' | 'alerta' | 'info'; text: string; to?: string }

export function todayInsights(data: DataSet, t = todayFn()): Insight[] {
  const out: Insight[] = []
  const week = addDays(t, 7)

  const review = reviewItems(data, t).length
  if (review) out.push({ tone: 'atencao', text: `Encontramos ${review} ${plural(review, 'movimentação que precisa', 'movimentações que precisam')} da sua revisão.`, to: '/atencao' })

  const late = data.transactions.filter((x) => x.type === 'despesa' && x.status !== 'pago' && !x.card_id && x.date < t && diffDays(x.date, t) <= 60 && !(x.status === 'previsto' && isPlanned(x)))
  if (late.length) out.push({ tone: 'alerta', text: `${late.length} ${plural(late.length, 'conta está atrasada', 'contas estão atrasadas')}: ${brl(late.reduce((a, x) => a + x.amount, 0))}.`, to: '/calendario' })

  const bills = data.transactions.filter((x) => x.type === 'despesa' && x.status !== 'pago' && !x.card_id && x.date >= t && x.date <= week)
  const invoices = data.cards.flatMap((c) => cardInvoices(c, data.transactions, t)).filter((i) => i.remaining > 0 && i.due >= t && i.due <= week)
  const debts = debtDues(data, week, t).filter((d) => d.date >= t)
  const n = bills.length + invoices.length + debts.length
  const total = bills.reduce((a, x) => a + x.amount, 0) + invoices.reduce((a, i) => a + i.remaining, 0) + debts.reduce((a, d) => a + d.amount, 0)
  out.push(n ? { tone: 'info', text: `Você tem ${n} ${plural(n, 'conta', 'contas')} para pagar nesta semana (${brl(total)}).`, to: '/calendario' }
    : { tone: 'bom', text: 'Nenhuma conta para pagar nesta semana.' })

  const s = safeToSpend(data, t)
  out.push(s.free > 0
    ? { tone: 'bom', text: `Você ainda pode gastar ${brl(s.perMonth)} até o fim do mês sem comprometer suas contas previstas (cerca de ${brl(s.perDay)} por dia).`, to: '/gastar' }
    : { tone: 'alerta', text: `Não sobra dinheiro livre neste mês: contas, faturas, metas e a margem de segurança passam do que você tem em ${brl(-s.free)}. Evite gastos extras.`, to: '/gastar' })

  const trends = categoryTrends(data, t)
  const down = trends.filter((x) => x.diff < 0).sort((a, b) => a.diff - b.diff)[0]
  const up = trends.find((x) => x.diff > 0)
  if (down) out.push({ tone: 'bom', text: `Você gastou menos com ${down.name.toLowerCase()} neste mês: ${brl(-down.diff)} abaixo do normal até hoje.` })
  if (up) out.push({ tone: 'atencao', text: `Os gastos com ${up.name.toLowerCase()} estão ${brl(up.diff)} acima do normal até hoje.`, to: '/relatorios' })

  const planned = data.transactions.filter((x) => isPlanned(x) && x.status === 'previsto' && x.date >= t && x.date <= week)
  for (const p of planned.slice(0, 2)) {
    const d = diffDays(t, p.date)
    out.push({ tone: 'info', text: `${d === 0 ? 'Hoje' : d === 1 ? 'Amanhã' : `Em ${d} dias`}: ${p.description} (${brl(p.amount)}).`, to: '/programados' })
  }

  const income = data.transactions.filter((x) => x.type === 'receita' && x.status !== 'pago' && x.date >= t && x.date <= week)
  if (income.length) out.push({ tone: 'info', text: `Deve entrar ${brl(income.reduce((a, x) => a + x.amount, 0))} nesta semana (${income.map((x) => x.description).slice(0, 2).join(', ')}).`, to: '/calendario' })

  const rank = { alerta: 0, atencao: 1, info: 2, bom: 3 }
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]).slice(0, 5)
}

/** Quanto falta pagar nos próximos dias (contas a pagar + faturas em aberto), incluindo o que já atrasou. */
export function toPay(data: DataSet, t = todayFn(), days = 30) {
  const until = addDays(t, days), since = addDays(t, -60)
  const bills = data.transactions.filter((x) => x.type === 'despesa' && x.status !== 'pago' && !x.card_id && x.date <= until && x.date >= since)
  const inv = data.cards.filter((c) => !c.archived).flatMap((c) => cardInvoices(c, data.transactions, t)).filter((i) => i.remaining > 0 && i.status !== 'aberta' || (i.remaining > 0 && i.due <= until))
  const debts = debtDues(data, until, t)
  return { total: round2(bills.reduce((a, x) => a + x.amount, 0) + inv.reduce((a, i) => a + i.remaining, 0) + debts.reduce((a, d) => a + d.amount, 0)), count: bills.length + inv.length + debts.length }
}
