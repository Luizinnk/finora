// Motor financeiro do FINORA: tudo é calculado a partir das movimentações reais.
//
// Regras de contabilização:
// - Saldo de conta: saldo inicial + movimentações PAGAS da conta.
// - Compra no cartão é despesa na data da compra; o pagamento da fatura é "pagamento_fatura"
//   (sai da conta, abate a fatura) e NÃO é despesa — assim nada é contado duas vezes.
// - Transferência entre contas próprias não é receita nem despesa.
// - Status: pago (efetivado), pendente (confirmado, a pagar/receber), previsto (estimativa).
import type { Account, Card, Category, CatKind, DataSet, Goal, GoalAllocation, Tx } from './types'
import { debtDues, type DebtDue } from './debts'
import { addDays, addMonths, daysIn, diffDays, monthEnd, monthStart, norm, parts, round2, sum, today as todayFn, ymd } from './format'

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const median = (a: number[]) => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2
}

// ---------- categorias ----------
export function catIndex(cats: Category[]) {
  const byId = new Map(cats.map((c) => [c.id, c]))
  const root = (id: string | null | undefined): Category | undefined => {
    let c = id ? byId.get(id) : undefined
    while (c?.parent_id) c = byId.get(c.parent_id)
    return c
  }
  return { byId, root }
}
export function kindOf(t: Tx, idx: ReturnType<typeof catIndex>): CatKind {
  const r = idx.root(t.category_id)
  if (r) return r.kind
  return t.type === 'receita' ? 'receita' : 'estilo'
}
export const catLabel = (id: string | null, idx: ReturnType<typeof catIndex>) => {
  const c = id ? idx.byId.get(id) : undefined
  if (!c) return 'Sem categoria'
  const p = c.parent_id ? idx.byId.get(c.parent_id) : undefined
  return p ? `${p.name} › ${c.name}` : c.name
}

// ---------- cartões ----------
export interface Invoice {
  card: Card
  month: string // 1º dia do mês de fechamento
  closing: string
  due: string
  total: number
  paid: number
  remaining: number
  status: 'aberta' | 'fechada' | 'vencida' | 'paga'
  items: Tx[]
}

/** Mês da fatura (mês de fechamento) para uma compra em `date`. */
export function invoiceMonthFor(card: Card, date: string) {
  const { y, m, d } = parts(date)
  const close = Math.min(card.closing_day, daysIn(y, m))
  if (d <= close) return ymd(y, m, 1)
  const n = new Date(y, m + 1, 1)
  return ymd(n.getFullYear(), n.getMonth(), 1)
}
export function invoiceDates(card: Card, month: string) {
  const { y, m } = parts(month)
  const closing = ymd(y, m, Math.min(card.closing_day, daysIn(y, m)))
  const dm = card.due_day > card.closing_day ? new Date(y, m, 1) : new Date(y, m + 1, 1)
  const due = ymd(dm.getFullYear(), dm.getMonth(), Math.min(card.due_day, daysIn(dm.getFullYear(), dm.getMonth())))
  return { closing, due }
}

export function cardInvoices(card: Card, txs: Tx[], t = todayFn()): Invoice[] {
  const map = new Map<string, Invoice>()
  const get = (month: string) => {
    let inv = map.get(month)
    if (!inv) {
      const { closing, due } = invoiceDates(card, month)
      inv = { card, month, closing, due, total: 0, paid: 0, remaining: 0, status: 'aberta', items: [] }
      map.set(month, inv)
    }
    return inv
  }
  for (const x of txs) {
    if (x.card_id !== card.id) continue
    const month = x.invoice_month || invoiceMonthFor(card, x.date)
    if (x.type === 'despesa' && x.status === 'previsto') continue // cobrança recorrente ainda não aconteceu
    const inv = get(month)
    if (x.type === 'despesa') { inv.total += x.amount; inv.items.push(x) }
    else if (x.type === 'receita') { inv.total -= x.amount; inv.items.push(x) } // estorno
    else if (x.type === 'pagamento_fatura') inv.paid += x.amount
  }
  for (const inv of map.values()) {
    inv.total = round2(inv.total)
    inv.paid = round2(inv.paid)
    inv.remaining = round2(Math.max(0, inv.total - inv.paid))
    inv.status = t <= inv.closing ? 'aberta' : inv.remaining <= 0.005 ? 'paga' : t > inv.due ? 'vencida' : 'fechada'
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function cardSummary(card: Card, txs: Tx[], t = todayFn()) {
  const invoices = cardInvoices(card, txs, t)
  const outstanding = round2(sum(invoices.map((i) => i.total - i.paid)))
  const current = invoices.find((i) => i.status === 'aberta') ?? null
  const toPay = invoices.filter((i) => i.status === 'fechada' || i.status === 'vencida')
  const future = invoices.filter((i) => i.status === 'aberta' && i !== current)
  return {
    invoices, current, toPay, future, outstanding,
    available: round2(card.limit_amount - outstanding),
    usedPct: card.limit_amount ? clamp01(outstanding / card.limit_amount) : 0,
  }
}

// ---------- contas ----------
export function accountBalance(acc: Account, txs: Tx[], upTo = '9999-12-31') {
  let bal = acc.opening_balance
  for (const x of txs) {
    if (x.status !== 'pago' || x.date > upTo) continue
    if (x.type === 'receita' && !x.card_id && x.account_id === acc.id) bal += x.amount
    else if (x.type === 'despesa' && !x.card_id && x.account_id === acc.id) bal -= x.amount
    else if (x.type === 'transferencia') {
      if (x.account_id === acc.id) bal -= x.amount
      if (x.to_account_id === acc.id) bal += x.amount
    } else if (x.type === 'pagamento_fatura' && x.account_id === acc.id) bal -= x.amount
  }
  return round2(bal)
}

export function balances(data: DataSet, upTo = '9999-12-31', t = todayFn()) {
  const byAccount = new Map<string, number>()
  let available = 0, invested = 0
  for (const a of data.accounts) {
    const b = accountBalance(a, data.transactions, upTo)
    byAccount.set(a.id, b)
    if (a.archived) continue
    if (a.kind === 'investimento') invested += b
    else available += b
  }
  void t
  // Dívida dos cartões: compras (inclui parcelas futuras já lançadas) − estornos − pagamentos de fatura.
  let cardDebt = 0
  for (const x of data.transactions) {
    if (!x.card_id || x.date > upTo) continue
    if (x.type === 'despesa' && x.status !== 'previsto') cardDebt += x.amount
    else if (x.type === 'receita' || x.type === 'pagamento_fatura') cardDebt -= x.amount
  }
  cardDebt = Math.max(0, cardDebt)
  const reserved = round2(sum(data.allocations.filter((a) => a.date <= upTo).map((a) => a.amount)))
  return {
    byAccount,
    available: round2(available),
    invested: round2(invested),
    cardDebt: round2(cardDebt),
    reserved,
    netWorth: round2(available + invested - cardDebt),
  }
}

// ---------- mês ----------
export interface MonthMetrics {
  month: string
  income: number // receitas pagas
  incomePending: number // confirmadas a receber
  incomeForecast: number // apenas previstas
  expenses: number // pagas + pendentes (inclui cartão)
  expensesPaid: number // só o que já saiu (compras no cartão incluídas)
  expensesForecast: number // previstas
  essential: number
  lifestyle: number
  investment: number
  consumption: number
  savings: number
  byCategory: Map<string, number> // categoria raiz → valor (pagas + pendentes)
}

export function monthMetrics(data: DataSet, month: string): MonthMetrics {
  const idx = catIndex(data.categories)
  const from = monthStart(month), to = monthEnd(month)
  let income = 0, incomePending = 0, incomeForecast = 0, expenses = 0, expensesPaid = 0, expensesForecast = 0
  let essential = 0, lifestyle = 0, investment = 0
  const byCategory = new Map<string, number>()
  for (const x of data.transactions) {
    if (x.date < from || x.date > to) continue
    if (x.type === 'receita' && !x.card_id) {
      if (x.status === 'pago') income += x.amount
      else if (x.status === 'pendente') incomePending += x.amount
      else incomeForecast += x.amount
    } else if (x.type === 'despesa') {
      if (x.status === 'previsto') { expensesForecast += x.amount; continue }
      expenses += x.amount
      if (x.status === 'pago') expensesPaid += x.amount // o que já saiu de verdade (compras no cartão incluídas)
      const k = kindOf(x, idx)
      if (k === 'essencial') essential += x.amount
      else if (k === 'investimento') investment += x.amount
      else lifestyle += x.amount
      const r = idx.root(x.category_id)?.id ?? ''
      byCategory.set(r, (byCategory.get(r) ?? 0) + x.amount)
    }
  }
  const totalIncome = income + incomePending
  const consumption = essential + lifestyle
  return {
    month: from, income: round2(income), incomePending: round2(incomePending), incomeForecast: round2(incomeForecast),
    expenses: round2(expenses), expensesPaid: round2(expensesPaid), expensesForecast: round2(expensesForecast),
    essential: round2(essential), lifestyle: round2(lifestyle), investment: round2(investment),
    consumption: round2(consumption), savings: round2(totalIncome - consumption), byCategory,
  }
}

export function monthSeries(data: DataSet, n = 6, t = todayFn()) {
  const out: (MonthMetrics & { label: string })[] = []
  for (let i = n - 1; i >= 0; i--) {
    const m = monthStart(addMonths(monthStart(t), -i))
    out.push({ ...monthMetrics(data, m), label: m })
  }
  return out
}

/** Média mensal dos últimos meses completos que têm movimentações. */
export function averages(data: DataSet, months = 3, t = todayFn()) {
  const list: MonthMetrics[] = []
  for (let i = 1; i <= months; i++) {
    const m = monthStart(addMonths(monthStart(t), -i))
    const mm = monthMetrics(data, m)
    if (mm.income + mm.incomePending + mm.expenses > 0) list.push(mm)
  }
  const avg = (f: (x: MonthMetrics) => number) => (list.length ? sum(list.map(f)) / list.length : 0)
  return {
    months: list.length,
    income: avg((x) => x.income + x.incomePending),
    expenses: avg((x) => x.expenses),
    essential: avg((x) => x.essential),
    lifestyle: avg((x) => x.lifestyle),
    consumption: avg((x) => x.consumption),
    list,
  }
}

export function netWorthSeries(data: DataSet, n = 12, t = todayFn()) {
  const out: { month: string; netWorth: number; available: number; invested: number }[] = []
  for (let i = n - 1; i >= 0; i--) {
    const m = monthStart(addMonths(monthStart(t), -i))
    const end = i === 0 ? t : monthEnd(m)
    const b = balances(data, end, end)
    out.push({ month: m, netWorth: b.netWorth, available: b.available, invested: b.invested })
  }
  return out
}

// ---------- metas ----------
export function goalProgress(g: Goal, allocations: GoalAllocation[], t = todayFn()) {
  const saved = round2(sum(allocations.filter((a) => a.goal_id === g.id).map((a) => a.amount)))
  const left = round2(Math.max(0, g.target - saved))
  const pctDone = g.target ? clamp01(saved / g.target) : 0
  let monthsLeft: number | null = null, monthly: number | null = null, onTrack = true
  if (g.deadline) {
    const a = parts(t), d = parts(g.deadline)
    monthsLeft = d.y * 12 + d.m - (a.y * 12 + a.m) + 1
    monthly = monthsLeft > 0 ? round2(left / monthsLeft) : null
    if (g.created_at) {
      const total = Math.max(1, diffDays(g.created_at.slice(0, 10), g.deadline))
      const elapsed = clamp01(diffDays(g.created_at.slice(0, 10), t) / total)
      onTrack = pctDone + 0.05 >= elapsed
    }
  }
  const since = addMonths(monthStart(t), -2)
  const pace = sum(allocations.filter((a) => a.goal_id === g.id && a.date >= since).map((a) => a.amount)) / 3
  const thisMonth = sum(allocations.filter((a) => a.goal_id === g.id && a.date >= monthStart(t)).map((a) => a.amount))
  return { saved, left, pct: pctDone, monthsLeft, monthly, onTrack, pace: round2(pace), thisMonth: round2(thisMonth), done: left <= 0 }
}

// ---------- próximos compromissos ----------
export interface Upcoming {
  date: string
  label: string
  amount: number
  kind: 'pagar' | 'receber' | 'fatura'
  status: 'pendente' | 'previsto' | 'vencida' | 'fechada' | 'aberta'
  tx?: Tx
  invoice?: Invoice
  debt?: DebtDue
}
export function upcoming(data: DataSet, days = 30, t = todayFn()): Upcoming[] {
  const until = addDays(t, days), since = addDays(t, -60)
  const out: Upcoming[] = []
  for (const x of data.transactions) {
    if (x.status === 'pago' || (x.card_id && !(x.status === 'previsto' && x.recurrence === 'nenhuma' && !x.installment_group)) || x.date > until || x.date < since) continue
    if (x.type === 'despesa') out.push({ date: x.date, label: x.description, amount: x.amount, kind: 'pagar', status: x.date < t && (x.status === 'pendente' || x.recurrence !== 'nenhuma') ? 'vencida' : x.status, tx: x })
    else if (x.type === 'receita') out.push({ date: x.date, label: x.description, amount: x.amount, kind: 'receber', status: x.status, tx: x })
  }
  for (const c of data.cards) {
    if (c.archived) continue
    for (const inv of cardInvoices(c, data.transactions, t)) {
      if (inv.remaining <= 0 || inv.due > until || inv.due < since) continue
      out.push({ date: inv.due, label: `Fatura ${c.name}`, amount: inv.remaining, kind: 'fatura', status: inv.status === 'paga' ? 'fechada' : inv.status, invoice: inv })
    }
  }
  for (const d of debtDues(data, until, t)) out.push({ date: d.date, label: `Parcela ${d.debt.name}`, amount: d.amount, kind: 'pagar', status: d.date < t ? 'vencida' : 'pendente', debt: d })
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

// ---------- quanto posso gastar ----------
export interface SpendItem { label: string; amount: number; sign: 1 | -1; note: string }
export function safeToSpend(data: DataSet, t = todayFn()) {
  const eom = monthEnd(t)
  const daysLeft = diffDays(t, eom) + 1
  const b = balances(data, '9999-12-31', t)
  const p = data.profile
  let incomeConfirmed = 0, incomeForecast = 0, bills = 0
  for (const x of data.transactions) {
    if (x.status === 'pago' || x.card_id || x.date > eom) continue
    if (x.type === 'receita') { if (x.status === 'pendente') incomeConfirmed += x.amount; else incomeForecast += x.amount }
    else if (x.type === 'despesa') bills += x.amount
  }
  let invoices = 0
  for (const c of data.cards) {
    if (c.archived) continue
    for (const inv of cardInvoices(c, data.transactions, t)) if (inv.due <= eom && inv.remaining > 0) invoices += inv.remaining
  }
  const debtsDue = sum(debtDues(data, eom, t).map((d) => d.amount))
  bills += debtsDue
  // contas que vencem logo depois do fim do mês, antes do próximo dinheiro entrar (até 15 dias):
  // sem isto, no dia 30 o aluguel do dia 5 pareceria dinheiro livre
  const nextIncome = data.transactions.filter((x) => x.type === 'receita' && x.status !== 'pago' && !x.card_id && x.date > t).map((x) => x.date).sort()[0]
  const limit = addDays(eom, 15)
  const before = nextIncome && nextIncome > eom && nextIncome <= limit ? addDays(nextIncome, -1) : nextIncome && nextIncome <= eom ? eom : limit
  let early = 0
  if (before > eom) {
    for (const x of data.transactions) if (x.type === 'despesa' && x.status !== 'pago' && !x.card_id && x.date > eom && x.date <= before) early += x.amount
    for (const c of data.cards) if (!c.archived) for (const inv of cardInvoices(c, data.transactions, t)) if (inv.remaining > 0 && inv.due > eom && inv.due <= before) early += inv.remaining
    early += sum(debtDues(data, before, t).filter((d) => d.date > eom).map((d) => d.amount))
  }
  let goalsMonth = 0
  for (const g of data.goals) {
    if (g.archived) continue
    const gp = goalProgress(g, data.allocations, t)
    if (gp.monthly && !gp.done) goalsMonth += Math.max(0, gp.monthly - gp.thisMonth)
  }
  const mm = monthMetrics(data, t)
  const incomeBase = Math.max(mm.income + mm.incomePending, p.monthly_income)
  const margin = round2((incomeBase * p.safety_margin_pct) / 100)
  const items: SpendItem[] = [
    { label: 'Saldo nas contas', amount: b.available, sign: 1, note: 'Soma das contas (sem investimentos), só com o que já foi pago ou recebido.' },
    { label: 'Reservado para metas', amount: b.reserved, sign: -1, note: 'Dinheiro que você separou virtualmente para as suas metas (inclui a reserva de emergência).' },
    { label: 'Receitas confirmadas a receber', amount: round2(incomeConfirmed), sign: 1, note: 'Receitas marcadas como pendentes até o fim do mês.' },
    { label: 'Contas a pagar', amount: round2(bills), sign: -1, note: 'Contas pendentes ou previstas até o fim do mês (inclui atrasadas, as que se repetem e parcelas de dívidas).' },
    { label: 'Faturas de cartão a vencer', amount: round2(invoices), sign: -1, note: 'O que falta pagar das faturas que vencem até o fim do mês.' },
    ...(early > 0 ? [{ label: 'Contas antes do próximo dinheiro entrar', amount: round2(early), sign: -1 as const, note: `Vencem no começo do mês que vem (até ${before.slice(8)}/${before.slice(5, 7)}), antes de entrar dinheiro novo.` }] : []),
    { label: 'Aportes das metas no mês', amount: round2(goalsMonth), sign: -1, note: 'O que ainda falta separar neste mês para as metas com prazo.' },
    { label: 'Margem de segurança', amount: margin, sign: -1, note: `${p.safety_margin_pct}% da renda do mês, para imprevistos (ajuste em Configurações).` },
  ]
  const free = round2(sum(items.map((i) => i.sign * i.amount)))
  const freeForecast = round2(free + incomeForecast)
  const perDay = round2(Math.max(0, free) / daysLeft)
  return {
    items, free, freeForecast, incomeForecast: round2(incomeForecast), daysLeft, until: eom,
    perDay, perWeek: round2(Math.min(Math.max(0, free), perDay * 7)), perMonth: Math.max(0, free),
    perDayForecast: round2(Math.max(0, freeForecast) / daysLeft),
    committed: round2(bills + invoices),
  }
}

// ---------- projeção do saldo até o fim do mês ----------
export function variablePace(data: DataSet, t = todayFn()) {
  const idx = catIndex(data.categories)
  const since = addDays(t, -60)
  const list = data.transactions.filter((x) => x.type === 'despesa' && x.status === 'pago' && x.date >= since && x.date <= t &&
    x.recurrence === 'nenhuma' && !x.installment_group && kindOf(x, idx) !== 'investimento')
  return round2(sum(list.map((x) => x.amount)) / 60)
}

export function projection(data: DataSet, t = todayFn()) {
  const eom = monthEnd(t)
  const b = balances(data, '9999-12-31', t)
  const pace = variablePace(data, t)
  const events = new Map<string, number>()
  const add = (d: string, v: number) => events.set(d < t ? t : d, (events.get(d < t ? t : d) ?? 0) + v)
  for (const x of data.transactions) {
    if (x.status === 'pago' || x.card_id || x.date > eom) continue
    if (x.type === 'receita') add(x.date, x.amount)
    else if (x.type === 'despesa') add(x.date, -x.amount)
  }
  for (const c of data.cards) for (const inv of cardInvoices(c, data.transactions, t)) if (inv.due <= eom && inv.remaining > 0) add(inv.due, -inv.remaining)
  for (const d of debtDues(data, eom, t)) add(d.date, -d.amount)
  const series: { date: string; balance: number }[] = []
  let bal = b.available
  for (let d = t; d <= eom; d = addDays(d, 1)) {
    bal += events.get(d) ?? 0
    if (d > t) bal -= pace
    series.push({ date: d, balance: round2(bal) })
  }
  const end = series.length ? series[series.length - 1].balance : bal
  const min = series.reduce((m, s) => (s.balance < m.balance ? s : m), series[0] ?? { date: t, balance: bal })
  return { start: b.available, end: round2(end), pace, series, min }
}

// ---------- recorrências e assinaturas ----------
export interface Recurring {
  key: string
  name: string
  amount: number
  previous: number | null
  months: number
  last: Tx
  next: string
  categoryId: string | null
  priceChanged: boolean
  isSubscription: boolean
  annual: number
}
export function detectRecurring(data: DataSet, t = todayFn()): Recurring[] {
  const idx = catIndex(data.categories)
  const since = monthStart(addMonths(t, -6))
  const groups = new Map<string, Tx[]>()
  for (const x of data.transactions) {
    if (x.type !== 'despesa' || x.installment_group || x.date < since || x.date > t) continue
    const root = idx.root(x.category_id)
    if (root && /^(mercado|alimentacao|lazer|compras)$/.test(norm(root.name)) && x.recurrence === 'nenhuma') continue
    const k = x.recurrence_group ?? norm(x.description).replace(/\d+/g, '').trim()
    if (!k) continue
    const arr = groups.get(k) ?? []
    arr.push(x)
    groups.set(k, arr)
  }
  const out: Recurring[] = []
  for (const [key, arr] of groups) {
    const done = arr.filter((x) => x.status === 'pago').sort((a, b) => a.date.localeCompare(b.date))
    const months = new Set(arr.map((x) => x.date.slice(0, 7))).size
    const declared = arr.some((x) => x.recurrence !== 'nenhuma')
    if (!declared && (months < 2 || arr.length > months * 1.5)) continue
    const amounts = arr.map((x) => x.amount)
    const med = median(amounts)
    if (!declared && amounts.some((a) => Math.abs(a - med) / med > 0.12)) continue
    const last = (done.length ? done : arr).at(-1)!
    const prevDone = done.length > 1 ? done[done.length - 2] : null
    const root = idx.root(last.category_id)
    const futureOcc = arr.filter((x) => x.date > t && x.status !== 'pago').sort((a, b) => a.date.localeCompare(b.date))[0]
    out.push({
      key, name: last.description, amount: last.amount, previous: prevDone?.amount ?? null, months, last,
      next: futureOcc?.date ?? addMonths(last.date, 1), categoryId: last.category_id,
      priceChanged: !!prevDone && Math.abs(prevDone.amount - last.amount) > 0.009,
      isSubscription: !!root && norm(root.name) === 'assinaturas',
      annual: round2(last.amount * 12),
    })
  }
  return out.sort((a, b) => b.amount - a.amount)
}

// ---------- duplicadas ----------
export function findDuplicates(txs: Tx[], ignored: string[] = []) {
  const ign = new Set(ignored)
  const dup = new Map<string, string>()
  const sorted = [...txs].filter((x) => x.type === 'despesa' || x.type === 'receita').sort((a, b) => a.date.localeCompare(b.date))
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]
      if (diffDays(a.date, b.date) > 2) break
      if (a.type !== b.type || Math.abs(a.amount - b.amount) > 0.009) continue
      if (a.installment_group && a.installment_group === b.installment_group) continue
      if (a.recurrence_group && a.recurrence_group === b.recurrence_group) continue
      const na = norm(a.description), nb = norm(b.description)
      const similar = na === nb || na.startsWith(nb.split(' ')[0]) || nb.startsWith(na.split(' ')[0])
      if (!similar) continue
      const pair = [a.id, b.id].sort().join(':')
      if (ign.has(pair)) continue
      dup.set(b.id, a.id)
    }
  }
  return dup
}

// ---------- orçamento ----------
export function budgetFor(data: DataSet, categoryId: string, month: string) {
  const m = monthStart(month)
  return data.budgets.find((b) => b.category_id === categoryId && b.month === m) ?? data.budgets.find((b) => b.category_id === categoryId && !b.month) ?? null
}
export function budgetRows(data: DataSet, month: string) {
  const mm = monthMetrics(data, month)
  const prev = averages(data, 3, month)
  const roots = data.categories.filter((c) => !c.parent_id && (c.kind === 'essencial' || c.kind === 'estilo' || c.kind === 'investimento'))
  return roots.map((c) => {
    const b = budgetFor(data, c.id, month)
    const spent = round2(mm.byCategory.get(c.id) ?? 0)
    const avg = prev.list.length ? round2(sum(prev.list.map((x) => x.byCategory.get(c.id) ?? 0)) / prev.list.length) : 0
    return { cat: c, budget: b?.amount ?? 0, budgetRow: b, spent, avg, pct: b?.amount ? spent / b.amount : 0, suggested: avg ? Math.ceil(avg / 10) * 10 : 0 }
  }).sort((a, b) => b.spent - a.spent || b.budget - a.budget)
}

// ---------- saúde financeira (0 a 100) ----------
export interface HealthItem { key: string; label: string; weight: number; score: number | null; value: string; explain: string; action: string }
export function healthScore(data: DataSet, t = todayFn()) {
  const idx = catIndex(data.categories)
  const avg = averages(data, 3, t)
  const cur = monthMetrics(data, t)
  const base = avg.months ? avg : { income: cur.income + cur.incomePending, consumption: cur.consumption, essential: cur.essential, expenses: cur.expenses }
  const income = base.income || data.profile.monthly_income
  const b = balances(data, '9999-12-31', t)
  const items: HealthItem[] = []
  const pctTxt = (v: number) => `${Math.round(v * 100)}%`
  const lin = (v: number, good: number, bad: number) => clamp01((bad - v) / (bad - good))

  if (income > 0) {
    const ratio = base.consumption / income
    const rows = budgetRows(data, t).filter((r) => r.budget > 0)
    const within = rows.filter((r) => r.spent <= r.budget).length
    const s = rows.length ? 0.6 * lin(ratio, 0.8, 1.1) + 0.4 * (within / rows.length) : lin(ratio, 0.8, 1.1)
    items.push({ key: 'despesas', label: 'Controle de despesas', weight: 20, score: s, value: `gastos = ${pctTxt(ratio)} da renda${rows.length ? ` · ${within}/${rows.length} orçamentos ok` : ''}`,
      explain: 'Compara o que você gasta (sem investimentos) com a sua renda e confere os orçamentos.', action: ratio > 0.9 ? 'Reduza os gastos de estilo de vida até ficarem abaixo de 80% da renda.' : rows.length ? 'Mantenha as categorias dentro do orçamento.' : 'Defina orçamentos para as principais categorias.' })
    const rate = (income - base.consumption) / income
    items.push({ key: 'economia', label: 'Capacidade de economia', weight: 20, score: lin(-rate, -0.2, 0), value: `sobra ${pctTxt(rate)} da renda`,
      explain: 'Quanto da renda sobra depois dos gastos. A referência é 20% ou mais.', action: rate < 0.2 ? `Para sobrar 20%, seria preciso liberar ${Math.max(0, Math.round(income * 0.2 - (income - base.consumption)))} reais por mês.` : 'Ótimo: direcione a sobra para metas e investimentos.' })
    const debtRatio = b.cardDebt / income
    items.push({ key: 'dividas', label: 'Endividamento', weight: 15, score: lin(debtRatio, 0.3, 1), value: `cartões = ${pctTxt(debtRatio)} da renda`,
      explain: 'Saldo em aberto nos cartões (incluindo parcelas futuras) em relação à renda mensal.', action: debtRatio > 0.3 ? 'Evite novas compras parceladas até o saldo dos cartões cair abaixo de 30% da renda.' : 'Endividamento sob controle.' })
    const commitments = monthlyCommitments(data, t)
    const commit = commitments / income
    items.push({ key: 'comprometimento', label: 'Comprometimento da renda', weight: 15, score: lin(commit, 0.5, 0.8), value: `${pctTxt(commit)} em contas fixas e parcelas`,
      explain: 'Contas recorrentes e parcelas que já estão contratadas para o próximo mês.', action: commit > 0.5 ? 'Renegocie contas fixas e evite novas parcelas.' : 'Bom espaço livre na renda.' })
  }
  const essential = base.essential || (income ? income * 0.5 : 0)
  const emergency = data.goals.find((g) => g.is_emergency && !g.archived)
  const emergencyTarget = essential * data.profile.emergency_months
  const emergencySaved = emergency ? goalProgress(emergency, data.allocations, t).saved : 0
  items.push({ key: 'reserva', label: 'Reserva de emergência', weight: 15, score: emergencyTarget ? clamp01(emergencySaved / emergencyTarget) : emergency ? 0.5 : 0,
    value: emergencyTarget ? `${pctTxt(clamp01(emergencySaved / emergencyTarget))} de ${data.profile.emergency_months} meses de gastos essenciais` : 'sem dados de gastos essenciais',
    explain: `Quanto da reserva ideal (${data.profile.emergency_months} meses dos gastos essenciais) você já separou.`, action: emergency ? 'Continue separando um valor fixo todo mês para a reserva.' : 'Crie a meta "Reserva de emergência" em Metas.' })
  let invMonths = 0
  for (let i = 1; i <= 3; i++) {
    const m = monthStart(addMonths(monthStart(t), -i)), e = monthEnd(m)
    const inv = data.transactions.some((x) => x.type === 'despesa' && x.date >= m && x.date <= e && kindOf(x, idx) === 'investimento') ||
      data.transactions.some((x) => x.type === 'transferencia' && x.date >= m && x.date <= e && data.accounts.find((a) => a.id === x.to_account_id)?.kind === 'investimento') ||
      data.allocations.some((a) => a.amount > 0 && a.date >= m && a.date <= e)
    if (inv) invMonths++
  }
  items.push({ key: 'investimentos', label: 'Regularidade dos investimentos', weight: 10, score: invMonths / 3, value: `${invMonths} de 3 meses com aporte`,
    explain: 'Meses recentes em que você investiu ou separou dinheiro para metas.', action: invMonths < 3 ? 'Programe um aporte mensal, mesmo pequeno.' : 'Excelente constância.' })
  const goals = data.goals.filter((g) => !g.archived && g.deadline)
  const onTrack = goals.filter((g) => goalProgress(g, data.allocations, t).onTrack).length
  items.push({ key: 'metas', label: 'Cumprimento de metas', weight: 5, score: goals.length ? onTrack / goals.length : 0, value: goals.length ? `${onTrack} de ${goals.length} no ritmo` : 'nenhuma meta com prazo',
    explain: 'Metas com prazo cujo valor guardado acompanha o tempo decorrido.', action: goals.length ? 'Use o valor mensal sugerido em cada meta.' : 'Crie uma meta com prazo.' })

  const valid = items.filter((i) => i.score !== null)
  const total = sum(valid.map((i) => i.weight))
  // Sem histórico suficiente (menos de 5 movimentações efetivadas), a nota enganaria: fica em branco.
  const enough = data.transactions.filter((x) => x.status !== 'previsto' && x.date <= t).length >= 5
  const score = total && enough ? Math.round((sum(valid.map((i) => (i.score ?? 0) * i.weight)) / total) * 100) : null
  const level = score == null ? 'sem dados' : score >= 80 ? 'Ótima' : score >= 60 ? 'Boa' : score >= 40 ? 'Atenção' : 'Crítica'
  return { score, level, items, incomeBasis: income, months: avg.months }
}

/** Contas recorrentes + parcelas previstas para o próximo mês. */
export function monthlyCommitments(data: DataSet, t = todayFn()) {
  const next = monthStart(addMonths(monthStart(t), 1)), end = monthEnd(next)
  return round2(sum(data.transactions.filter((x) => x.type === 'despesa' && x.date >= next && x.date <= end && (x.recurrence !== 'nenhuma' || x.installment_group)).map((x) => x.amount)))
}

// ---------- gastos incomuns ----------
export function unusualExpenses(data: DataSet, t = todayFn()) {
  const from = monthStart(t), hist0 = addDays(from, -90)
  const out: { tx: Tx; typical: number; ratio: number }[] = []
  for (const x of data.transactions) {
    if (x.type !== 'despesa' || x.date < from || x.date > t || x.installment_group || x.recurrence !== 'nenhuma' || x.amount < 80) continue
    const hist = data.transactions.filter((o) => o.type === 'despesa' && o.category_id === x.category_id && o.date >= hist0 && o.date < from && !o.installment_group).map((o) => o.amount)
    if (hist.length < 4) continue
    const med = median(hist)
    if (med && x.amount >= med * 2.5) out.push({ tx: x, typical: round2(med), ratio: x.amount / med })
  }
  return out.sort((a, b) => b.ratio - a.ratio)
}

/** Variação por categoria no mês atual contra a média dos 3 meses anteriores (mesmo período do mês). */
export function categoryTrends(data: DataSet, t = todayFn()) {
  const idx = catIndex(data.categories)
  const cut = parts(t).d
  const spend = (m: string) => {
    const map = new Map<string, number>()
    const e = monthEnd(m)
    for (const x of data.transactions) {
      if (x.type !== 'despesa' || x.status === 'previsto' || x.date < m || x.date > e || parts(x.date).d > cut) continue
      const r = idx.root(x.category_id)
      if (!r || r.kind === 'investimento') continue
      map.set(r.id, (map.get(r.id) ?? 0) + x.amount)
    }
    return map
  }
  const now = spend(monthStart(t))
  const prev: Map<string, number>[] = []
  for (let i = 1; i <= 3; i++) {
    const m = monthStart(addMonths(monthStart(t), -i))
    if (data.transactions.some((x) => x.date.startsWith(m.slice(0, 7)))) prev.push(spend(m))
  }
  if (!prev.length) return []
  const ids = new Set([...now.keys(), ...prev.flatMap((p) => [...p.keys()])])
  return [...ids].map((id) => {
    const a = now.get(id) ?? 0
    const avg = sum(prev.map((p) => p.get(id) ?? 0)) / prev.length
    return { id, name: idx.byId.get(id)?.name ?? '', now: round2(a), avg: round2(avg), diff: round2(a - avg), rel: avg ? (a - avg) / avg : 1 }
  }).filter((x) => Math.abs(x.diff) >= 50 && Math.abs(x.rel) >= 0.25).sort((a, b) => b.diff - a.diff)
}

export const today = todayFn
export type Cats = ReturnType<typeof catIndex>
