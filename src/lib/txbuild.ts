// Monta as movimentações a partir de um lançamento: parcelas, recorrências e fatura do cartão.
import type { DataSet, PayMethod, Recurrence, Tx, TxStatus, TxType, TxSource } from './types'
import { addDays, addMonths, round2, today as todayFn, uid } from './format'
import { invoiceMonthFor } from './finance'

export interface TxInput {
  type: TxType
  description: string
  amount: number // total
  date: string
  category_id: string | null
  account_id: string | null
  to_account_id?: string | null
  card_id: string | null
  payment_method: PayMethod | null
  status: TxStatus
  installments: number
  recurrence: Recurrence
  notes?: string | null
  invoice_month?: string | null
  import_hash?: string | null
  time?: string | null
  source?: TxSource
  debt_id?: string | null
  needs_review?: boolean
  review_reason?: string | null
  external_id?: string | null
  receipt_path?: string | null
}

const HORIZON: Record<Exclude<Recurrence, 'nenhuma'>, number> = { mensal: 12, semanal: 26, anual: 3 }
const step = (d: string, r: Recurrence, i: number) => (r === 'semanal' ? addDays(d, 7 * i) : r === 'anual' ? addMonths(d, 12 * i) : addMonths(d, i))

export function buildTransactions(input: TxInput, data: Pick<DataSet, 'cards'>): Tx[] {
  const card = input.card_id ? data.cards.find((c) => c.id === input.card_id) ?? null : null
  const base = {
    // pagamento de fatura sai de uma conta (account_id) para um cartão (card_id); compra no cartão não usa conta
    type: input.type, category_id: input.category_id, account_id: card && input.type !== 'pagamento_fatura' ? null : input.account_id,
    to_account_id: input.type === 'transferencia' ? input.to_account_id ?? null : null,
    card_id: card ? card.id : input.type === 'pagamento_fatura' ? input.card_id : null,
    payment_method: card && input.type !== 'pagamento_fatura' ? 'credito' as PayMethod : input.payment_method, notes: input.notes ?? null,
    installment_group: null as string | null, installment_no: null as number | null, installment_total: null as number | null,
    recurrence: 'nenhuma' as Recurrence, recurrence_group: null as string | null, import_hash: input.import_hash ?? null,
    // sempre explícitos: em inserções em lote, um campo ausente viraria nulo no banco
    time: input.time ?? null, source: input.source ?? ('manual' as TxSource), debt_id: input.debt_id ?? null,
    needs_review: input.needs_review ?? false, review_reason: input.review_reason ?? null, external_id: input.external_id ?? null,
    receipt_path: input.receipt_path ?? null,
  }
  if (input.type === 'pagamento_fatura') {
    return [{ ...base, id: uid(), description: input.description, amount: round2(input.amount), date: input.date, status: 'pago', invoice_month: input.invoice_month ?? null }]
  }
  const n = input.type === 'despesa' && input.installments > 1 ? Math.min(120, input.installments) : 1
  if (n > 1) {
    const group = uid()
    const per = Math.floor((input.amount * 100) / n) / 100
    const firstInvoice = card ? invoiceMonthFor(card, input.date) : null
    return Array.from({ length: n }, (_, i) => ({
      ...base, id: uid(), description: `${input.description} (${i + 1}/${n})`, date: addMonths(input.date, i),
      amount: i === n - 1 ? round2(input.amount - per * (n - 1)) : per,
      status: (card ? 'pago' : i === 0 ? input.status : 'pendente') as TxStatus,
      invoice_month: firstInvoice ? addMonths(firstInvoice, i) : null,
      installment_group: group, installment_no: i + 1, installment_total: n, import_hash: i === 0 ? base.import_hash : null,
    }))
  }
  if (input.recurrence !== 'nenhuma' && input.type !== 'transferencia') {
    const group = uid()
    return Array.from({ length: HORIZON[input.recurrence] }, (_, i) => {
      const date = step(input.date, input.recurrence, i)
      return {
        ...base, id: uid(), description: input.description, amount: round2(input.amount), date,
        status: (i === 0 ? input.status : 'previsto') as TxStatus,
        invoice_month: card ? invoiceMonthFor(card, date) : null,
        recurrence: input.recurrence, recurrence_group: group, import_hash: i === 0 ? base.import_hash : null,
      }
    })
  }
  return [{
    ...base, id: uid(), description: input.description, amount: round2(input.amount), date: input.date,
    // compra no cartão já aconteceu; só o gasto programado (previsto) espera você confirmar
    status: card && input.status !== 'previsto' ? 'pago' : input.status, invoice_month: card ? input.invoice_month || invoiceMonthFor(card, input.date) : null,
  }]
}

/** Mantém as recorrências com 6+ meses à frente e confirma cobranças automáticas no cartão. */
export function ensureRecurrences(data: DataSet, t = todayFn()) {
  const inserts: Tx[] = []
  const confirm: string[] = []
  const groups = new Map<string, Tx[]>()
  for (const x of data.transactions) {
    if (x.recurrence_group && x.recurrence !== 'nenhuma') {
      const g = groups.get(x.recurrence_group) ?? []
      g.push(x)
      groups.set(x.recurrence_group, g)
    }
    if (x.card_id && x.type === 'despesa' && x.status === 'previsto' && x.recurrence !== 'nenhuma' && x.date <= t) confirm.push(x.id)
  }
  const card = (id: string | null) => data.cards.find((c) => c.id === id) ?? null
  for (const [group, arr] of groups) {
    arr.sort((a, b) => a.date.localeCompare(b.date))
    const last = arr[arr.length - 1]
    const r = last.recurrence
    const ahead = r === 'semanal' ? addDays(t, 60) : r === 'anual' ? addMonths(t, 12) : addMonths(t, 6)
    const until = r === 'semanal' ? addDays(t, 180) : r === 'anual' ? addMonths(t, 36) : addMonths(t, 12)
    if (last.date >= ahead) continue
    const c = card(last.card_id)
    for (let i = 1; ; i++) {
      const date = step(last.date, r, i)
      if (date > until) break
      inserts.push({
        ...last, id: uid(), date, status: 'previsto', recurrence_group: group, import_hash: null,
        invoice_month: c ? invoiceMonthFor(c, date) : null, created_at: undefined,
      })
    }
  }
  return { inserts, confirm }
}

/** O que muda ao marcar como pago: se pagou ANTES do vencimento, vale a data de hoje (e a fatura certa, no cartão). */
export function paidPatch(x: Tx, cards: DataSet['cards'], t = todayFn()): Partial<Tx> {
  if (x.date <= t) return { status: 'pago' }
  const card = x.card_id ? cards.find((c) => c.id === x.card_id) : null
  return { status: 'pago', date: t, ...(card ? { invoice_month: invoiceMonthFor(card, t) } : {}) }
}
