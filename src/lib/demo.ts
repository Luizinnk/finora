// Dados fictícios do modo demonstração (nunca vão para a sua conta).
import type { Account, Budget, Card, Category, DataSet, Goal, GoalAllocation, Tx, Debt } from './types'
import { addMonths, daysIn, monthStart, parts, today as todayFn, uid, ymd } from './format'
import { DEFAULT_CATEGORIES } from './defaults'
import { buildTransactions, type TxInput } from './txbuild'
import { invoiceDates } from './finance'

export function buildDemo(t = todayFn()): DataSet {
  let seed = 11
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const categories: Category[] = []
  for (const [name, kind, icon, subs] of DEFAULT_CATEGORIES) {
    const id = uid()
    categories.push({ id, name, kind, icon, parent_id: null })
    for (const s of subs) categories.push({ id: uid(), name: s, kind, icon, parent_id: id })
  }
  const cat = (path: string) => {
    const [p, s] = path.split(' › ')
    const parent = categories.find((c) => !c.parent_id && c.name === p)!
    return s ? categories.find((c) => c.parent_id === parent.id && c.name === s)!.id : parent.id
  }
  const conta: Account = { id: uid(), name: 'Conta Nubank', kind: 'corrente', scope: 'pessoal', opening_balance: 3200, archived: false }
  const carteira: Account = { id: uid(), name: 'Carteira', kind: 'dinheiro', scope: 'pessoal', opening_balance: 180, archived: false }
  const invest: Account = { id: uid(), name: 'Investimentos', kind: 'investimento', scope: 'pessoal', opening_balance: 14000, archived: false }
  const card: Card = { id: uid(), name: 'Cartão Nubank', limit_amount: 9000, closing_day: 3, due_day: 10, pay_account_id: conta.id, archived: false }
  const txs: Tx[] = []
  const add = (i: Partial<TxInput> & Pick<TxInput, 'type' | 'description' | 'amount' | 'date'>) =>
    txs.push(...buildTransactions({
      category_id: null, account_id: conta.id, card_id: null, payment_method: 'pix', status: 'pago',
      installments: 1, recurrence: 'nenhuma', ...i,
    }, { cards: [card] }))

  const start = monthStart(addMonths(t, -5))
  const day = (m: string, d: number) => { const { y, m: mm } = parts(m); return ymd(y, mm, Math.min(d, daysIn(y, mm))) }
  const st = (d: string) => (d <= t ? 'pago' : 'pendente') as Tx['status']

  // recorrências (começam há 5 meses e seguem 12 ocorrências)
  add({ type: 'receita', description: 'Salário', amount: 6500, date: day(start, 5), category_id: cat('Salário'), payment_method: 'transferencia', recurrence: 'mensal' })
  add({ type: 'despesa', description: 'Aluguel', amount: 1800, date: day(start, 10), category_id: cat('Moradia › Aluguel'), payment_method: 'boleto', recurrence: 'mensal' })
  add({ type: 'despesa', description: 'Condomínio', amount: 450, date: day(start, 10), category_id: cat('Moradia › Condomínio'), payment_method: 'boleto', recurrence: 'mensal' })
  add({ type: 'despesa', description: 'Internet Vivo Fibra', amount: 109.9, date: day(start, 15), category_id: cat('Contas da casa › Internet'), recurrence: 'mensal' })
  add({ type: 'despesa', description: 'Spotify', amount: 21.9, date: day(start, 18), category_id: cat('Assinaturas'), card_id: card.id, recurrence: 'mensal' })
  add({ type: 'despesa', description: 'Smart Fit', amount: 119.9, date: day(start, 7), category_id: cat('Saúde › Academia'), card_id: card.id, recurrence: 'mensal' })

  for (let k = 0; k < 6; k++) {
    const m = monthStart(addMonths(start, k))
    const last = m.slice(0, 7) === t.slice(0, 7) ? parts(t).d : daysIn(parts(m).y, parts(m).m)
    const rd = () => day(m, 1 + Math.floor(rnd() * last))
    // a cada mês: atualiza status das recorrências até hoje
    add({ type: 'despesa', description: 'Conta de luz Enel', amount: 160 + Math.round(rnd() * 60), date: day(m, 12), category_id: cat('Contas da casa › Luz'), status: st(day(m, 12)) })
    add({ type: 'despesa', description: 'Netflix', amount: k < 3 ? 44.9 : 55.9, date: day(m, 12), category_id: cat('Assinaturas'), card_id: card.id })
    for (let i = 0; i < 3; i++) add({ type: 'despesa', description: i ? 'Mercado' : 'Atacadão', amount: 220 + Math.round(rnd() * 200), date: rd(), category_id: cat('Mercado'), payment_method: 'debito' })
    for (let i = 0; i < 5 + Math.floor(rnd() * 4) + (k === 5 ? 4 : 0); i++) add({ type: 'despesa', description: 'iFood', amount: 35 + Math.round(rnd() * 40), date: rd(), category_id: cat('Alimentação › Delivery'), card_id: card.id })
    for (let i = 0; i < 7; i++) add({ type: 'despesa', description: 'Uber', amount: 15 + Math.round(rnd() * 25), date: rd(), category_id: cat('Transporte › Aplicativos'), card_id: card.id })
    for (let i = 0; i < 4; i++) add({ type: 'despesa', description: 'Café', amount: 8 + Math.round(rnd() * 10), date: rd(), category_id: cat('Alimentação › Café e lanches'), payment_method: 'pix' })
    add({ type: 'despesa', description: 'Restaurante', amount: 90 + Math.round(rnd() * 80), date: rd(), category_id: cat('Alimentação › Restaurantes'), card_id: card.id })
    add({ type: 'despesa', description: 'Posto Shell', amount: 180 + Math.round(rnd() * 60), date: rd(), category_id: cat('Transporte › Combustível'), payment_method: 'debito' })
    if (k % 2 === 0) add({ type: 'despesa', description: 'Cinema e jantar', amount: 140 + Math.round(rnd() * 120), date: rd(), category_id: cat('Lazer › Passeios'), card_id: card.id })
    if (k % 3 === 1) add({ type: 'despesa', description: 'Drogasil', amount: 40 + Math.round(rnd() * 50), date: rd(), category_id: cat('Saúde › Farmácia'), payment_method: 'debito' })
    // aporte mensal nos investimentos (transferência entre contas próprias: não é despesa)
    if (day(m, 6) <= t) txs.push(...buildTransactions({ type: 'transferencia', description: 'Aporte mensal', amount: 700, date: day(m, 6), category_id: null, account_id: conta.id, to_account_id: invest.id, card_id: null, payment_method: 'transferencia', status: 'pago', installments: 1, recurrence: 'nenhuma' }, { cards: [card] }))
  }
  // compra parcelada no cartão
  add({ type: 'despesa', description: 'Notebook Dell', amount: 3600, date: day(monthStart(addMonths(t, -2)), 20), category_id: cat('Compras › Eletrônicos'), card_id: card.id, installments: 10 })
  // gasto fora do padrão neste mês
  add({ type: 'despesa', description: 'Mercado do mês (estoque)', amount: 980, date: day(monthStart(t), Math.min(2, parts(t).d)), category_id: cat('Mercado'), payment_method: 'debito' })
  // dívida com parcelas já pagas
  const debt: Debt = { id: uid(), name: 'Empréstimo pessoal', creditor: 'Banco', kind: 'emprestimo', amount_total: 6000, monthly_payment: 540, interest_month: 2.1, due_day: 15, started_on: day(monthStart(addMonths(t, -4)), 15), archived: false }
  for (let i = 4; i >= 1; i--) {
    const d = day(monthStart(addMonths(t, -i + 1)), 15)
    if (d <= t) add({ type: 'despesa', description: 'Parcela empréstimo pessoal', amount: 540, date: d, category_id: cat('Dívidas › Empréstimo'), payment_method: 'boleto', debt_id: debt.id })
  }
  // registros automáticos (um precisa de revisão)
  add({ type: 'despesa', description: 'Pix enviado para João', amount: 45, date: t, time: '12:41:00', category_id: null, source: 'notificacao', needs_review: true, review_reason: 'Categoria desconhecida' })
  add({ type: 'despesa', description: 'Padaria Pão Quente', amount: 18.5, date: t, time: '08:12:00', category_id: cat('Alimentação › Café e lanches'), payment_method: 'debito', source: 'notificacao' })
  // gastos programados (datas futuras)
  const natal = parts(t).m === 11 && parts(t).d > 25 ? ymd(parts(t).y + 1, 11, 25) : ymd(parts(t).y, 11, 25)
  add({ type: 'despesa', description: 'Presentes de Natal da família', amount: 600, date: natal, category_id: cat('Presentes › Natal'), status: 'previsto' })
  add({ type: 'despesa', description: 'Viagem de férias', amount: 2400, date: day(monthStart(addMonths(t, 4)), 15), category_id: cat('Lazer › Viagens'), status: 'previsto' })
  add({ type: 'despesa', description: 'IPVA', amount: 1350, date: day(monthStart(addMonths(t, 2)), 20), category_id: cat('Transporte › Manutenção do carro'), payment_method: 'boleto', status: 'previsto' })
  // freela a receber
  add({ type: 'receita', description: 'Freela site', amount: 1200, date: day(monthStart(addMonths(t, 1)), 8), category_id: cat('Renda extra › Freelance'), status: 'pendente' })

  // recorrências: ocorrências passadas viram pagas
  for (const x of txs) if (x.recurrence !== 'nenhuma' && x.date <= t) x.status = 'pago'

  // pagamentos das faturas já fechadas e vencidas
  const invoicesPaid = new Set<string>()
  for (const x of txs) if (x.card_id && x.invoice_month) invoicesPaid.add(x.invoice_month)
  for (const m of [...invoicesPaid].sort()) {
    const { due } = invoiceDates(card, m)
    if (due >= t) continue
    const total = txs.filter((x) => x.card_id === card.id && x.invoice_month === m && x.type === 'despesa' && x.status !== 'previsto').reduce((a, x) => a + x.amount, 0)
    if (total > 0) txs.push(...buildTransactions({ type: 'pagamento_fatura', description: `Pagamento fatura ${card.name}`, amount: Math.round(total * 100) / 100, date: due, category_id: null, account_id: conta.id, card_id: card.id, payment_method: 'pix', status: 'pago', installments: 1, recurrence: 'nenhuma', invoice_month: m }, { cards: [card] }))
  }

  const reserva: Goal = { id: uid(), name: 'Reserva de emergência', icon: '🛟', target: 25000, deadline: null, is_emergency: true, archived: false, created_at: `${addMonths(t, -5)}T12:00:00Z` }
  const viagem: Goal = { id: uid(), name: 'Viagem para a Europa', icon: '✈️', target: 15000, deadline: monthStart(addMonths(t, 12)), is_emergency: false, archived: false, created_at: `${addMonths(t, -3)}T12:00:00Z` }
  const allocations: GoalAllocation[] = [
    { id: uid(), goal_id: reserva.id, amount: 6000, date: addMonths(t, -4), note: 'Início da reserva' },
    { id: uid(), goal_id: reserva.id, amount: 500, date: addMonths(t, -1), note: null },
    { id: uid(), goal_id: viagem.id, amount: 1800, date: addMonths(t, -2), note: null },
  ]
  const budgets: Budget[] = [
    ['Alimentação', 700], ['Mercado', 1400], ['Transporte', 650], ['Lazer', 350], ['Compras', 500], ['Assinaturas', 120],
  ].map(([n, v]) => ({ id: uid(), category_id: cat(n as string), amount: v as number, month: null }))

  return {
    profile: {
      id: 'demo', display_name: 'Visitante', income_type: 'fixa', monthly_income: 6500, safety_margin_pct: 10, emergency_months: 6,
      budget_split: { essencial: 50, estilo: 30, poupanca: 20 }, settings: {}, onboarded: true,
    },
    accounts: [conta, carteira, invest], cards: [card], categories, goals: [reserva, viagem], allocations,
    transactions: txs.sort((a, b) => a.date.localeCompare(b.date)), budgets, rules: [], debts: [debt],
  }
}
