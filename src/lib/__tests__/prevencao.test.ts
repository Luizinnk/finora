import { describe, expect, it } from 'vitest'
import { cashflow, risks, simulateSpend } from '../risk'
import { debtDues } from '../debts'
import { monthMetrics, safeToSpend, upcoming } from '../finance'
import { computeAlerts } from '../alerts'
import { toPay } from '../insights'
import { buildTransactions, paidPatch } from '../txbuild'
import { account, card, dataset, tx } from './helpers'
import type { Debt } from '../types'

const debt = (p: Partial<Debt> = {}): Debt => ({ id: 'd1', name: 'Empréstimo', creditor: null, kind: 'emprestimo', amount_total: 1000, monthly_payment: 300, interest_month: 0, due_day: 10, started_on: '2026-10-01', archived: false, ...p })

describe('dívidas viram compromisso', () => {
  it('parcela sem pagamento entra em falta pagar, próximos, posso gastar e lembretes', () => {
    const a = account('Conta', 1000)
    const t = '2026-12-08'
    const com = dataset({ accounts: [a], debts: [debt({ started_on: '2026-12-01' })], profile: { ...dataset().profile, monthly_income: 0 } })
    const sem = { ...com, debts: [] }
    expect(debtDues(com, '2026-12-31', t)).toMatchObject([{ date: '2026-12-10', amount: 300 }])
    expect(toPay(com, t).total - toPay(sem, t).total).toBe(300) // 30 dias: só a parcela de dezembro
    expect(upcoming(com, 10, t).map((u) => u.label)).toContain('Parcela Empréstimo')
    expect(safeToSpend(com, t).committed).toBe(300)
    expect(computeAlerts(com, t).map((x) => x.title)).toContain('Parcela Empréstimo vence em 2 dias')
  })
  it('mês já pago não gera parcela de novo e a última parcela não passa do saldo', () => {
    const pays = [tx({ type: 'despesa', amount: 300, date: '2026-12-05', debt_id: 'd1' })]
    const d = dataset({ debts: [debt()], transactions: [...pays, tx({ type: 'despesa', amount: 300, date: '2026-11-10', debt_id: 'd1' }), tx({ type: 'despesa', amount: 300, date: '2026-10-10', debt_id: 'd1' })] })
    expect(debtDues(d, '2027-03-31', '2026-12-08')).toMatchObject([{ date: '2027-01-10', amount: 100 }])
  })
})

describe('quanto posso gastar no fim do mês', () => {
  it('reserva o aluguel que vence antes do próximo salário', () => {
    const a = account('Conta', 3000)
    const d = dataset({ accounts: [a], profile: { ...dataset().profile, monthly_income: 0, safety_margin_pct: 0 }, transactions: [
      tx({ type: 'despesa', amount: 1800, date: '2026-12-05', status: 'previsto', recurrence: 'mensal', recurrence_group: 'g', description: 'Aluguel' }),
      tx({ type: 'receita', amount: 5000, date: '2026-12-08', status: 'previsto', recurrence: 'mensal', recurrence_group: 's', description: 'Salário' }),
      tx({ type: 'despesa', amount: 900, date: '2026-12-12', status: 'previsto', description: 'Depois do salário' }),
    ] })
    expect(safeToSpend(d, '2026-11-28').free).toBe(1200)
  })
})

describe('fluxo de 60 dias', () => {
  const a = account('Conta', 1000)
  const t = '2026-11-30'
  const rent = tx({ type: 'despesa', amount: 1500, date: '2026-12-05', status: 'pendente', description: 'Aluguel' })
  const pay = tx({ type: 'receita', amount: 3000, date: '2026-12-03', status: 'previsto', description: 'Salário' })
  it('enxerga além do fim do mês e separa o que é certo do que é previsto', () => {
    const f = cashflow(dataset({ accounts: [a], transactions: [rent, pay] }), t)
    expect(f.negative).toBeNull()
    expect(f.negativeCertain?.date).toBe('2026-12-05')
    expect(f.series.at(-1)?.date).toBe('2027-01-29')
  })
  it('avisa quando vai faltar e quando depende de dinheiro não confirmado', () => {
    const falta = risks(dataset({ accounts: [a], transactions: [rent] }), t)
    expect(falta.status).toBe('risco')
    expect(falta.list[0]).toMatchObject({ id: 'falta', level: 'alta' })
    expect(risks(dataset({ accounts: [a], transactions: [rent, pay] }), t).list.map((r) => r.id)).toContain('depende')
  })
  it('simula uma compra', () => {
    const f = cashflow(dataset({ accounts: [a], transactions: [pay, rent] }), t)
    expect(simulateSpend(f, 500).ok).toBe(true)
    expect(simulateSpend(f, 1200)).toMatchObject({ ok: false, low: -200 })
  })
  it('entrada vencida e não recebida não conta como dinheiro', () => {
    const f = cashflow(dataset({ accounts: [a], transactions: [tx({ type: 'receita', amount: 900, date: '2026-11-20', status: 'pendente' })] }), t)
    expect(f.min.balance).toBe(1000)
  })
  it('cobrança recorrente futura do cartão entra na fatura certa', () => {
    const c = card('Cartão', 3, 10)
    const f = cashflow(dataset({ accounts: [a], cards: [c], transactions: [tx({ type: 'despesa', amount: 55, date: '2026-12-12', card_id: c.id, invoice_month: '2027-01-01', status: 'previsto', recurrence: 'mensal', recurrence_group: 'n' })] }), t)
    expect(f.events).toMatchObject([{ date: '2027-01-10', amount: -55 }])
  })
})

describe('o que saiu e o que está atrasado', () => {
  it('"saiu" só conta o que foi pago', () => {
    const m = monthMetrics(dataset({ transactions: [tx({ type: 'despesa', amount: 100, date: '2026-12-01' }), tx({ type: 'despesa', amount: 400, date: '2026-12-02', status: 'pendente' })] }), '2026-12-02')
    expect(m.expensesPaid).toBe(100)
    expect(m.expenses).toBe(500)
  })
  it('conta que se repete e venceu sem pagar aparece como atrasada', () => {
    const d = dataset({ transactions: [tx({ type: 'despesa', amount: 100, date: '2026-11-25', status: 'previsto', recurrence: 'mensal', recurrence_group: 'g', description: 'Internet' })] })
    expect(upcoming(d, 30, '2026-12-02')[0].status).toBe('vencida')
    expect(risks(d, '2026-12-02').list.map((r) => r.id)).toContain('atraso')
  })
  it('pagar antes do vencimento registra a saída no dia em que aconteceu', () => {
    const c = card('Cartão', 3, 10)
    expect(paidPatch(tx({ type: 'despesa', amount: 1, date: '2026-12-20', status: 'pendente' }), [], '2026-12-02')).toEqual({ status: 'pago', date: '2026-12-02' })
    expect(paidPatch(tx({ type: 'despesa', amount: 1, date: '2026-12-20', status: 'previsto', card_id: c.id }), [c], '2026-12-02')).toEqual({ status: 'pago', date: '2026-12-02', invoice_month: '2026-12-01' })
    expect(paidPatch(tx({ type: 'despesa', amount: 1, date: '2026-11-20', status: 'pendente' }), [], '2026-12-02')).toEqual({ status: 'pago' })
  })
})

describe('gasto programado no cartão', () => {
  it('fica previsto até você confirmar; compra normal no cartão continua confirmada', () => {
    const c = card('Cartão', 3, 10)
    const base = { type: 'despesa' as const, description: 'Presente', amount: 150, date: '2026-12-25', category_id: null, account_id: null, card_id: c.id, payment_method: 'credito' as const, installments: 1, recurrence: 'nenhuma' as const }
    expect(buildTransactions({ ...base, status: 'previsto' }, { cards: [c] })[0].status).toBe('previsto')
    expect(buildTransactions({ ...base, status: 'pago' }, { cards: [c] })[0].status).toBe('pago')
    expect(buildTransactions({ ...base, status: 'pendente' }, { cards: [c] })[0].status).toBe('pago')
  })
})
