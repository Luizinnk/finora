// Dívidas: quanto falta, quanto tempo para quitar e quanto de juros (estimativas simples e transparentes).
import type { DataSet, Debt } from './types'
import { addDays, addMonths, daysIn, monthStart, parts, round2, sum, today as todayFn, ymd } from './format'

export function debtStatus(d: Debt, data: Pick<DataSet, 'transactions'>, t = todayFn()) {
  const payments = data.transactions.filter((x) => x.debt_id === d.id && x.type === 'despesa')
  const paid = round2(sum(payments.filter((x) => x.status === 'pago').map((x) => x.amount)))
  const remaining = round2(Math.max(0, d.amount_total - paid))
  const r = (d.interest_month ?? 0) / 100
  const P = d.monthly_payment ?? 0
  let months: number | null = null
  if (remaining <= 0) months = 0
  else if (P > 0) {
    if (r === 0) months = Math.ceil(remaining / P)
    else if (r * remaining < P) months = Math.ceil(-Math.log(1 - (r * remaining) / P) / Math.log(1 + r))
    else months = Infinity // a parcela não cobre nem os juros
  }
  const interest = months != null && Number.isFinite(months) && P > 0 ? round2(Math.max(0, months * P - remaining)) : null
  return {
    paid, remaining, pct: d.amount_total ? Math.min(1, paid / d.amount_total) : 0, months, interest,
    end: months != null && Number.isFinite(months) ? addMonths(t, months) : null,
    lastPayment: payments.filter((x) => x.status === 'pago').sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
  }
}

/** Ordem sugerida para quitar: primeiro a de juros mais altos (paga menos juros no total). */
export function payoffOrder(data: DataSet, t = todayFn()) {
  return data.debts.filter((d) => !d.archived).map((d) => ({ d, s: debtStatus(d, data, t) })).filter((x) => x.s.remaining > 0)
    .sort((a, b) => (b.d.interest_month ?? 0) - (a.d.interest_month ?? 0) || a.s.remaining - b.s.remaining)
}

export interface DebtDue { debt: Debt; date: string; amount: number }
/**
 * Parcelas de dívida que ainda não têm pagamento no mês (atrasadas há até 30 dias e futuras até `until`).
 * Mês com pagamento ligado à dívida (feito ou já lançado) não gera parcela, para não contar duas vezes.
 */
export function debtDues(data: Pick<DataSet, 'transactions'> & { debts?: Debt[] }, until: string, t = todayFn()): DebtDue[] {
  const out: DebtDue[] = []
  const since = addDays(t, -30)
  for (const d of data.debts ?? []) {
    if (d.archived || !d.monthly_payment || !d.due_day) continue
    const pays = data.transactions.filter((x) => x.debt_id === d.id && x.type === 'despesa')
    let left = round2(d.amount_total - sum(pays.map((x) => x.amount)))
    const months = new Set(pays.map((x) => x.date.slice(0, 7)))
    for (let m = monthStart(since); m <= until && left > 0.005; m = addMonths(m, 1)) {
      const { y, m: mm } = parts(m)
      const date = ymd(y, mm, Math.min(d.due_day, daysIn(y, mm)))
      if (date < since || date > until || date < d.started_on || months.has(m.slice(0, 7))) continue
      const amount = round2(Math.min(d.monthly_payment, left))
      out.push({ debt: d, date, amount })
      left = round2(left - amount)
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
