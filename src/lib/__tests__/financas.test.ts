import { describe, expect, it } from 'vitest'
import { accountBalance, balances, cardInvoices, findDuplicates, monthMetrics } from '../finance'
import { buildTransactions, ensureRecurrences } from '../txbuild'
import { account, card, catId, dataset, tx } from './helpers'

const T = '2026-11-20'

describe('saldos', () => {
  it('soma só o que foi pago/recebido de verdade', () => {
    const a = account('Conta', 1000)
    const txs = [
      tx({ type: 'despesa', amount: 200, date: '2026-11-02', account_id: a.id }),
      tx({ type: 'receita', amount: 500, date: '2026-11-05', account_id: a.id }),
      tx({ type: 'despesa', amount: 999, date: '2026-11-25', account_id: a.id, status: 'pendente' }),
      tx({ type: 'despesa', amount: 50, date: '2026-12-10', account_id: a.id, status: 'previsto' }),
    ]
    expect(accountBalance(a, txs)).toBe(1300)
  })
  it('não conta compra no cartão como saída da conta', () => {
    const a = account('Conta', 1000), c = card('Cartão')
    const txs = [tx({ type: 'despesa', amount: 300, date: '2026-11-02', card_id: c.id, invoice_month: '2026-11-01' })]
    expect(accountBalance(a, txs)).toBe(1000)
  })
})

describe('transferências entre contas próprias', () => {
  it('mudam o saldo de cada conta, mas não são gasto nem ganho', () => {
    const a = account('A', 1000), b = account('B', 0)
    const t = tx({ type: 'transferencia', amount: 300, date: '2026-11-03', account_id: a.id, to_account_id: b.id })
    const d = dataset({ accounts: [a, b], transactions: [t] })
    const bal = balances(d, '9999-12-31', T)
    expect(bal.byAccount.get(a.id)).toBe(700)
    expect(bal.byAccount.get(b.id)).toBe(300)
    expect(bal.available).toBe(1000)
    const mm = monthMetrics(d, T)
    expect(mm.expenses).toBe(0)
    expect(mm.income).toBe(0)
  })
})

describe('cartão de crédito', () => {
  it('pagar a fatura não conta a despesa duas vezes', () => {
    const a = account('Conta', 2000), c = card('Cartão', 3, 10)
    const d = dataset({ accounts: [a], cards: [c] })
    d.transactions = [
      ...buildTransactions({ type: 'despesa', description: 'Mercado', amount: 500, date: '2026-10-20', category_id: catId(d.categories, 'Mercado'), account_id: null, card_id: c.id, payment_method: 'credito', status: 'pago', installments: 1, recurrence: 'nenhuma' }, d),
    ]
    const inv = cardInvoices(c, d.transactions, T)[0]
    d.transactions.push(...buildTransactions({ type: 'pagamento_fatura', description: 'Pagamento fatura', amount: inv.remaining, date: '2026-11-10', category_id: null, account_id: a.id, card_id: c.id, payment_method: 'pix', status: 'pago', installments: 1, recurrence: 'nenhuma', invoice_month: inv.month }, d))
    expect(monthMetrics(d, '2026-10-20').expenses).toBe(500)
    expect(monthMetrics(d, '2026-11-20').expenses).toBe(0)
    expect(accountBalance(a, d.transactions)).toBe(1500)
    expect(cardInvoices(c, d.transactions, T)[0].remaining).toBe(0)
    expect(balances(d, '9999-12-31', T).cardDebt).toBe(0)
  })
  it('estorno no cartão abate a fatura e não vira "dinheiro que entrou"', () => {
    const c = card('Cartão')
    const d = dataset({ cards: [c] })
    d.transactions = [
      tx({ type: 'despesa', amount: 200, date: '2026-11-01', card_id: c.id, invoice_month: '2026-11-01' }),
      tx({ type: 'receita', amount: 50, date: '2026-11-02', card_id: c.id, invoice_month: '2026-11-01', description: 'Estorno' }),
    ]
    expect(cardInvoices(c, d.transactions, T)[0].total).toBe(150)
    expect(monthMetrics(d, T).income).toBe(0)
  })
  it('compra prevista no cartão fica fora da fatura até acontecer', () => {
    const c = card('Cartão')
    const d = dataset({ cards: [c], transactions: [tx({ type: 'despesa', amount: 80, date: '2026-12-01', card_id: c.id, invoice_month: '2026-12-01', status: 'previsto' })] })
    expect(cardInvoices(c, d.transactions, T)).toHaveLength(0)
  })
})

describe('parcelamentos', () => {
  it('as parcelas somam exatamente o total e caem em faturas seguidas', () => {
    const c = card('Cartão', 3, 10)
    const rows = buildTransactions({ type: 'despesa', description: 'TV', amount: 1000, date: '2026-11-20', category_id: null, account_id: null, card_id: c.id, payment_method: 'credito', status: 'pago', installments: 3, recurrence: 'nenhuma' }, { cards: [c] })
    expect(rows).toHaveLength(3)
    expect(Math.round(rows.reduce((a, x) => a + x.amount, 0) * 100)).toBe(100000)
    expect(rows.map((x) => x.invoice_month)).toEqual(['2026-12-01', '2027-01-01', '2027-02-01'])
    expect(rows.map((x) => x.description)).toEqual(['TV (1/3)', 'TV (2/3)', 'TV (3/3)'])
  })
  it('parcela de valor quebrado: a última ajusta os centavos', () => {
    const rows = buildTransactions({ type: 'despesa', description: 'Curso', amount: 100, date: '2026-11-01', category_id: null, account_id: 'x', card_id: null, payment_method: 'boleto', status: 'pendente', installments: 3, recurrence: 'nenhuma' }, { cards: [] })
    expect(rows.map((x) => x.amount)).toEqual([33.33, 33.33, 33.34])
  })
})

describe('recorrências', () => {
  it('cobrança recorrente no cartão é confirmada no dia; gasto programado no cartão não', () => {
    const c = card('Cartão')
    const d = dataset({ cards: [c] })
    const rec = tx({ type: 'despesa', amount: 30, date: '2026-11-15', card_id: c.id, status: 'previsto', recurrence: 'mensal', recurrence_group: 'g1' })
    const plan = tx({ type: 'despesa', amount: 150, date: '2026-11-15', card_id: c.id, status: 'previsto', description: 'Presente' })
    d.transactions = [rec, plan]
    const { confirm } = ensureRecurrences(d, T)
    expect(confirm).toContain(rec.id)
    expect(confirm).not.toContain(plan.id)
  })
})

describe('duplicadas', () => {
  it('acha a repetida e respeita o "não é duplicada"', () => {
    const a = tx({ type: 'despesa', amount: 42.5, date: '2026-11-10', description: 'Uber' })
    const b = tx({ type: 'despesa', amount: 42.5, date: '2026-11-11', description: 'UBER *TRIP' })
    const c = tx({ type: 'despesa', amount: 42.5, date: '2026-11-11', description: 'Farmácia' })
    const dups = findDuplicates([a, b, c])
    expect(dups.get(b.id)).toBe(a.id)
    expect(dups.has(c.id)).toBe(false)
    expect(findDuplicates([a, b], [[a.id, b.id].sort().join(':')]).size).toBe(0)
  })
})

import { debtStatus } from '../debts'
describe('dívidas', () => {
  it('desconta só pagamentos feitos e estima o prazo com juros', () => {
    const d = { id: 'd1', name: 'Empréstimo', creditor: null, kind: 'emprestimo' as const, amount_total: 1000, monthly_payment: 100, interest_month: 0, due_day: 10, started_on: '2026-01-01', archived: false }
    const txs = [tx({ type: 'despesa', amount: 100, date: '2026-10-10', debt_id: 'd1' }), tx({ type: 'despesa', amount: 100, date: '2026-12-10', debt_id: 'd1', status: 'previsto' })]
    const s = debtStatus(d, { transactions: txs }, T)
    expect(s.paid).toBe(100)
    expect(s.remaining).toBe(900)
    expect(s.months).toBe(9)
    expect(debtStatus({ ...d, interest_month: 15 }, { transactions: txs }, T).months).toBe(Infinity)
  })
})
