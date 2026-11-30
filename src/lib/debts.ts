// Dívidas: quanto falta, quanto tempo para quitar e quanto de juros (estimativas simples e transparentes).
import type { DataSet, Debt } from './types'
import { addMonths, round2, sum, today as todayFn } from './format'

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
