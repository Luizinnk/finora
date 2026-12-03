// Prevenção: enxerga problemas antes de acontecerem (próximos 60 dias) e diz o que fazer.
// Só usa o que está cadastrado; cada aviso explica o motivo. Nada é garantido.
import type { DataSet } from './types'
import { addDays, addMonths, brl, daysIn, diffDays, fmtDate, monthStart, parts, plural, round2, sum, today as todayFn } from './format'
import { averages, balances, budgetRows, cardInvoices, cardSummary, detectRecurring, findDuplicates, invoiceDates, monthMetrics, monthlyCommitments, variablePace } from './finance'
import { debtDues, debtStatus } from './debts'
import { isPlanned } from './planned'
import { similarity } from './reconcile'

export interface FlowEvent { date: string; label: string; amount: number; certain: boolean }
export interface FlowPoint { date: string; balance: number; certain: number }

/**
 * Saldo dia a dia. "balance" conta as entradas previstas; "certain" só as confirmadas ("para receber").
 * Entradas com data vencida não contam: ainda não chegaram.
 */
export function cashflow(data: DataSet, t = todayFn(), days = 60) {
  const until = addDays(t, days)
  const events: FlowEvent[] = []
  const at = (d: string) => (d < t ? t : d)
  for (const x of data.transactions) {
    if (x.status === 'pago' || x.card_id || x.date > until) continue
    if (x.type === 'despesa') events.push({ date: at(x.date), label: x.description, amount: -x.amount, certain: true })
    else if (x.type === 'receita' && x.date >= t) events.push({ date: x.date, label: x.description, amount: x.amount, certain: x.status === 'pendente' })
  }
  for (const c of data.cards) {
    const byMonth = new Map<string, number>() // cobranças futuras que ainda vão entrar na fatura
    for (const x of data.transactions) if (x.card_id === c.id && x.type === 'despesa' && x.status === 'previsto' && x.invoice_month) byMonth.set(x.invoice_month, (byMonth.get(x.invoice_month) ?? 0) + x.amount)
    for (const inv of cardInvoices(c, data.transactions, t)) {
      const total = inv.remaining + (byMonth.get(inv.month) ?? 0)
      byMonth.delete(inv.month)
      if (total > 0 && inv.due <= until) events.push({ date: at(inv.due), label: `Fatura ${c.name}`, amount: -round2(total), certain: true })
    }
    for (const [m, v] of byMonth) { const due = invoiceDates(c, m).due; if (due <= until && due >= t) events.push({ date: due, label: `Fatura ${c.name}`, amount: -round2(v), certain: true }) }
  }
  for (const d of debtDues(data, until, t)) events.push({ date: at(d.date), label: `Parcela ${d.debt.name}`, amount: -d.amount, certain: true })

  const pace = variablePace(data, t)
  const start = balances(data, '9999-12-31', t).available
  const series: FlowPoint[] = []
  let bal = start, sure = start
  for (let d = t; d <= until; d = addDays(d, 1)) {
    for (const e of events) if (e.date === d) { bal += e.amount; if (e.certain) sure += e.amount }
    if (d > t) { bal -= pace; sure -= pace }
    series.push({ date: d, balance: round2(bal), certain: round2(sure) })
  }
  const low = (k: 'balance' | 'certain') => series.reduce((m, s) => (s[k] < m[k] ? s : m), series[0])
  const firstNeg = (k: 'balance' | 'certain') => series.find((s) => s[k] < -0.005) ?? null
  return { start, pace, until, events: events.sort((a, b) => a.date.localeCompare(b.date)), series, min: low('balance'), minCertain: low('certain'), negative: firstNeg('balance'), negativeCertain: firstNeg('certain') }
}

/** "E se eu gastar?": menor saldo dos próximos 60 dias depois de uma compra à vista hoje. */
export function simulateSpend(flow: ReturnType<typeof cashflow>, amount: number) {
  const low = flow.series.reduce((m, s) => (s.balance < m.balance ? s : m), flow.series[0])
  return { low: round2(low.balance - amount), date: low.date, ok: low.balance - amount >= 0 }
}

export type RiskLevel = 'alta' | 'media'
export interface Risk { id: string; level: RiskLevel; title: string; why: string; action: string; to: string }

export function risks(data: DataSet, t = todayFn()): { status: 'ok' | 'atencao' | 'risco'; list: Risk[]; flow: ReturnType<typeof cashflow> } {
  const flow = cashflow(data, t)
  const list: Risk[] = []
  const add = (id: string, level: RiskLevel, title: string, why: string, action: string, to: string) => list.push({ id, level, title, why, action, to })
  const b = balances(data, '9999-12-31', t)
  const d = (s: string) => fmtDate(s).slice(0, 5)

  // 1) dinheiro que vai faltar
  if (flow.negative) {
    const next = flow.events.filter((e) => e.amount < 0 && e.date >= t && e.date <= flow.negative!.date).sort((x, y) => x.amount - y.amount)[0]
    add('falta', 'alta', `Vai faltar dinheiro em ${d(flow.negative.date)}`, `No ritmo atual, faltam até ${brl(-flow.min.balance)} até ${d(flow.min.date)}.${next ? ` O maior peso é “${next.label}” (${brl(-next.amount)}).` : ''}`, 'Adie um gasto, renegocie uma data ou corte despesas do dia a dia.', '/calendario')
  } else if (flow.negativeCertain) {
    add('depende', 'media', 'Suas contas dependem de um dinheiro ainda não confirmado', `Se as entradas previstas atrasarem, o saldo fica negativo em ${d(flow.negativeCertain.date)} (falta de até ${brl(-flow.minCertain.certain)}).`, 'Confirme a data dos recebimentos antes de assumir gastos novos.', '/calendario')
  }
  for (const a of data.accounts) {
    const v = b.byAccount.get(a.id) ?? 0
    if (!a.archived && v < -0.005) add(`neg:${a.id}`, 'alta', `${a.name} está com saldo negativo`, `Saldo de ${brl(v)}: pode estar gerando juros de cheque especial.`, 'Cubra o saldo ou confira se falta registrar alguma entrada.', '/contas')
  }

  // 2) contas em atraso e próximas
  const late = data.transactions.filter((x) => x.type === 'despesa' && x.status !== 'pago' && !(x.status === 'previsto' && isPlanned(x)) && !x.card_id && x.date < t && diffDays(x.date, t) <= 90)
  const lateInv = data.cards.filter((c) => !c.archived).flatMap((c) => cardInvoices(c, data.transactions, t)).filter((i) => i.status === 'vencida')
  const lateDebt = debtDues(data, addDays(t, -1), t)
  const nLate = late.length + lateInv.length + lateDebt.length
  if (nLate) add('atraso', 'alta', `${nLate} ${plural(nLate, 'conta atrasada', 'contas atrasadas')}`, `Somam ${brl(sum(late.map((x) => x.amount)) + sum(lateInv.map((i) => i.remaining)) + sum(lateDebt.map((x) => x.amount)))} e podem ter multa e juros.`, 'Pague as de juros maiores primeiro (cartão e cheque especial).', '/calendario')

  // 3) cartões
  for (const c of data.cards) {
    if (c.archived || !c.limit_amount) continue
    const s = cardSummary(c, data.transactions, t)
    if (s.usedPct >= 0.8) add(`limite:${c.id}`, s.usedPct >= 0.95 ? 'alta' : 'media', `${c.name}: ${Math.round(s.usedPct * 100)}% do limite usado`, `Restam ${brl(Math.max(0, s.available))}. As parcelas futuras também ocupam o limite.`, 'Evite novas parcelas até a próxima fatura.', '/contas')
  }

  // 4) orçamentos: avisa antes de estourar
  const { y, m, d: day } = parts(t)
  for (const r of budgetRows(data, t)) {
    if (!r.budget) continue
    const projected = day >= 5 ? (r.spent / day) * daysIn(y, m) : 0
    if (r.spent > r.budget) add(`orc:${r.cat.id}`, 'media', `${r.cat.name} passou do limite`, `Gastou ${brl(r.spent)} de ${brl(r.budget)}.`, 'Segure essa categoria até o fim do mês ou ajuste o limite.', '/orcamentos')
    else if (projected > r.budget * 1.1 && r.spent >= r.budget * 0.5) add(`orc:${r.cat.id}`, 'media', `${r.cat.name} deve passar do limite`, `No ritmo atual chega a ${brl(projected)} (limite ${brl(r.budget)}).`, `Para caber, gaste até ${brl(Math.max(0, (r.budget - r.spent) / Math.max(1, daysIn(y, m) - day)))} por dia.`, '/orcamentos')
  }

  // 5) dívidas e peso das contas fixas
  let debtMonthly = 0
  for (const x of data.debts) {
    if (x.archived) continue
    const s = debtStatus(x, data, t)
    if (s.remaining <= 0) continue
    debtMonthly += x.monthly_payment ?? 0
    if (s.months === Infinity) add(`div:${x.id}`, 'alta', `${x.name}: a parcela não cobre os juros`, 'A dívida cresce mesmo pagando em dia.', 'Renegocie a taxa ou aumente a parcela.', '/dividas')
  }
  const avg = averages(data, 3, t)
  const income = avg.income || data.profile.monthly_income
  const fixed = monthlyCommitments(data, t) + debtMonthly
  if (income > 0 && fixed / income >= 0.5) add('fixas', fixed / income >= 0.7 ? 'alta' : 'media', `${Math.round((fixed / income) * 100)}% da renda já está comprometida`, `Contas fixas, parcelas e dívidas somam ${brl(fixed)} por mês.`, 'Evite assumir parcelas novas e revise as assinaturas.', '/assinaturas')

  // 6) mês passado no vermelho e reserva
  const prev = monthMetrics(data, addMonths(monthStart(t), -1))
  if (prev.income > 0 && prev.expenses > prev.income) add('vermelho', 'media', 'No mês passado saiu mais do que entrou', `Entraram ${brl(prev.income)} e saíram ${brl(prev.expenses)}.`, 'Veja onde dá para cortar.', '/relatorios')
  const emergency = new Set(data.goals.filter((g) => g.is_emergency && !g.archived).map((g) => g.id))
  const reserve = sum(data.allocations.filter((a) => emergency.has(a.goal_id)).map((a) => a.amount)) + b.invested
  if (avg.essential > 0 && reserve < avg.essential) add('reserva', 'media', 'Reserva menor que 1 mês de gastos essenciais', `Guardado: ${brl(reserve)}. Um mês essencial custa cerca de ${brl(avg.essential)}.`, 'Separe um valor fixo todo mês, mesmo pequeno.', '/metas')

  // 7) conta que sumiu e dados desatualizados
  for (const r of detectRecurring(data, t)) {
    const days = diffDays(r.next, t)
    const open = data.transactions.some((x) => x.status !== 'pago' && x.date >= addDays(r.next, -10) && x.date <= addDays(r.next, 40) && similarity(x.description, r.name) >= 0.6)
    if (r.months >= 3 && !r.last.card_id && days >= 5 && days <= 35 && !open) add(`sumiu:${r.key}`, 'media', `Não achei “${r.name}” deste mês`, `Costuma aparecer perto de ${d(r.next)} (${brl(r.amount)}).`, 'Confira se pagou e registre, para não virar atraso.', '/calendario')
  }
  const lastDay = data.transactions.filter((x) => x.status === 'pago' && x.date <= t).map((x) => x.date).sort().at(-1)
  if (lastDay && diffDays(lastDay, t) >= 5) add('parado', 'media', `Nada registrado há ${diffDays(lastDay, t)} dias`, 'Os valores podem estar diferentes do seu banco.', 'Importe o extrato ou registre o que faltou.', '/extrato?importar=1')
  const dups = findDuplicates(data.transactions.filter((x) => x.date >= addDays(t, -45)), data.profile.settings.ignoredDuplicates).size
  if (dups) add('dup', 'media', `${dups} ${plural(dups, 'possível cobrança repetida', 'possíveis cobranças repetidas')}`, 'Pode ser lançamento em dobro ou cobrança duplicada do banco.', 'Confira e peça estorno se for o caso.', '/atencao')

  list.sort((x, y) => (x.level === y.level ? 0 : x.level === 'alta' ? -1 : 1))
  return { status: list.some((r) => r.level === 'alta') ? 'risco' : list.length ? 'atencao' : 'ok', list, flow }
}
