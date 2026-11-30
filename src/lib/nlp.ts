// Lançamento em linguagem natural: "Gastei R$ 35 no Uber hoje", "Recebi R$ 2.500 de salário",
// "Comprei um notebook de R$ 3.000 em 10 parcelas". O resultado é sempre mostrado para confirmação.
import type { DataSet, PayMethod, TxStatus, TxType } from './types'
import { addDays, daysIn, norm, parseMoney, parts, today as todayFn, ymd } from './format'
import { suggestCategory } from './categorize'

export interface Parsed {
  type: TxType
  amount: number | null
  description: string
  date: string
  categoryId: string | null
  paymentMethod: PayMethod | null
  cardId: string | null
  accountId: string | null
  installments: number
  status: TxStatus
  understood: string[]
}

const FILLERS = new Set(['no', 'na', 'nos', 'nas', 'de', 'do', 'da', 'dos', 'das', 'com', 'em', 'por', 'pra', 'pro', 'para', 'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'reais', 'real', 'r$', 'conto', 'contos', 'pila', 'via', 'pelo', 'pela', 'e', 'foi', 'me', 'meu', 'minha', 'vista', 'valor', 'total'])
const TYPE_IN = new Set(['recebi', 'ganhei', 'entrou', 'receita', 'entrada', 'vendi', 'caiu', 'recebimento'])
const TYPE_OUT = new Set(['gastei', 'paguei', 'comprei', 'gasto', 'despesa', 'saida', 'pagar', 'paga', 'pagamento', 'torrei'])
const PAY: Record<string, PayMethod> = { pix: 'pix', debito: 'debito', credito: 'credito', cartao: 'credito', dinheiro: 'dinheiro', especie: 'dinheiro', boleto: 'boleto', transferencia: 'transferencia', ted: 'transferencia', doc: 'transferencia' }
const WEEK: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 }

export function parseNatural(text: string, data: DataSet, t = todayFn()): Parsed | null {
  const raw = String(text || '').trim()
  if (!raw) return null
  // separa "R$35" em "R$ 35" e tira pontuação final das palavras
  const tokens = raw.replace(/r\$\s*/gi, 'R$ ').split(/\s+/).filter(Boolean)
  const w = tokens.map((x) => norm(x.replace(/[!?;:.]+$/, '')).replace(/ /g, '') || x.toLowerCase())
  const used = tokens.map(() => false)
  const r: Parsed = {
    type: 'despesa', amount: null, description: '', date: t, categoryId: null, paymentMethod: null,
    cardId: null, accountId: null, installments: 1, status: 'pago', understood: [],
  }
  let typeSaid = false, due = false, dayOfMonth = 0, dateSet = false
  for (let i = 0; i < w.length; i++) {
    const x = w[i]
    if (TYPE_IN.has(x)) { r.type = 'receita'; typeSaid = true; used[i] = true; continue }
    if (TYPE_OUT.has(x)) { typeSaid = true; if (x === 'pagar') due = true; used[i] = true; continue }
    if (x === 'vence' || x === 'vencimento' || x === 'vencer') { due = true; used[i] = true; continue }
    if (PAY[x]) { r.paymentMethod = PAY[x]; used[i] = true; continue }
    if (x === 'hoje') { r.date = t; dateSet = true; used[i] = true; continue }
    if (x === 'ontem') { r.date = addDays(t, -1); dateSet = true; used[i] = true; continue }
    if (x === 'anteontem') { r.date = addDays(t, -2); dateSet = true; used[i] = true; continue }
    if (x === 'amanha') { r.date = addDays(t, 1); dateSet = true; used[i] = true; continue }
    const wd = WEEK[x.replace(/feira$/, '')]
    if (wd !== undefined) { const { y, m, d } = parts(t); const dow = new Date(y, m, d).getDay(); r.date = addDays(t, -((dow - wd + 7) % 7)); dateSet = true; used[i] = true; continue }
    if (x === 'dia' && /^\d{1,2}$/.test(w[i + 1] ?? '')) { dayOfMonth = +w[i + 1]; used[i] = used[i + 1] = true; i++; continue }
    if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(tokens[i])) {
      const [d, m, y0] = tokens[i].split('/').map(Number)
      const y = y0 ? (y0 < 100 ? 2000 + y0 : y0) : parts(t).y
      if (m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m - 1)) { r.date = ymd(y, m - 1, d); dateSet = true; used[i] = true; continue }
    }
    if (/^\d{1,3}x$/.test(x)) { r.installments = +x.slice(0, -1); used[i] = true; if (w[i - 1] === 'em') used[i - 1] = true; continue }
    if (/^\d{1,3}$/.test(x) && /^(vezes|parcelas|parcela|x|prestacoes)$/.test(w[i + 1] ?? '')) {
      r.installments = +x; used[i] = used[i + 1] = true; if (w[i - 1] === 'em') used[i - 1] = true; i++; continue
    }
  }
  // valor: o número precedido de R$, senão o último número que sobrou
  let amountIdx = tokens.findIndex((tk, i) => !used[i] && i > 0 && tokens[i - 1] === 'R$' && !Number.isNaN(parseMoney(tk)))
  if (amountIdx < 0) {
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (used[i]) continue
      const m = tokens[i].replace(/[!?;:]+$/, '').replace(/\.$/, '').match(/^(?:R\$)?(\d[\d.,]*)(?:reais|real|conto|contos|k)?$/i)
      if (m && !Number.isNaN(parseMoney(m[1]))) { amountIdx = i; break }
    }
  }
  if (amountIdx >= 0) {
    let tk = tokens[amountIdx].replace(/[!?;:]+$/, '').replace(/\.$/, '')
    const k = /k$/i.test(tk)
    tk = tk.replace(/^R\$/i, '').replace(/(reais|real|contos?|k)$/i, '')
    const v = parseMoney(tk)
    if (!Number.isNaN(v) && v > 0) { r.amount = Math.round((k ? v * 1000 : v) * 100) / 100; used[amountIdx] = true }
    if (amountIdx > 0 && tokens[amountIdx - 1] === 'R$') used[amountIdx - 1] = true
    // "10 parcelas de 200" / "10x de 200": o valor dito é o de cada parcela → total = parcelas × valor
    const j = amountIdx - (tokens[amountIdx - 1] === 'R$' ? 1 : 0)
    if (r.amount && r.installments > 1 && w[j - 1] === 'de' && (/^(vezes|parcelas|parcela|x|prestacoes)$/.test(w[j - 2] ?? '') || /^\d{1,3}x$/.test(w[j - 2] ?? ''))) {
      r.amount = Math.round(r.amount * r.installments * 100) / 100
      used[j - 1] = true
      r.understood.push(`${r.installments} parcelas de ${r.amount / r.installments}`)
    }
  }
  if (dayOfMonth) {
    const { y, m, d } = parts(t)
    let yy = y, mm = m
    if (due && dayOfMonth < d) { const n = new Date(y, m + 1, 1); yy = n.getFullYear(); mm = n.getMonth() }
    r.date = ymd(yy, mm, Math.min(dayOfMonth, daysIn(yy, mm)))
    dateSet = true
  }
  tokens.forEach((tk, i) => { if (tk === 'R$') used[i] = true })
  // descrição: o que sobrou, sem palavras soltas nas pontas
  const keep = tokens.map((_, i) => i).filter((i) => !used[i])
  while (keep.length && FILLERS.has(w[keep[0]])) keep.shift()
  while (keep.length && FILLERS.has(w[keep[keep.length - 1]])) keep.pop()
  let desc = keep.map((i) => tokens[i]).join(' ').replace(/^[,.;:\-–\s]+|[,.;:\-–\s]+$/g, '')
  desc = desc.replace(/^(no|na|de|do|da|com|em)\s+/i, '')
  r.description = desc ? desc[0].toUpperCase() + desc.slice(1) : ''

  r.categoryId = suggestCategory(r.description || raw, r.type, data)
  if (!typeSaid && !r.categoryId) {
    const asIncome = suggestCategory(r.description || raw, 'receita', data)
    if (asIncome) { r.type = 'receita'; r.categoryId = asIncome }
  }
  if (!r.description) r.description = r.categoryId ? data.categories.find((c) => c.id === r.categoryId)?.name ?? '' : r.type === 'receita' ? 'Receita' : 'Despesa'
  if (r.type === 'receita') r.installments = 1
  if (r.installments > 1 && !r.paymentMethod) r.paymentMethod = 'credito'
  // cartão: se pagou no crédito e há cartão cadastrado
  const cards = data.cards.filter((c) => !c.archived)
  if (r.type === 'despesa' && r.paymentMethod === 'credito' && cards.length) {
    const named = cards.find((c) => norm(raw).includes(norm(c.name)))
    r.cardId = (named ?? cards[0]).id
  } else {
    const accs = data.accounts.filter((a) => !a.archived && a.kind !== 'investimento')
    const named = accs.find((a) => norm(raw).includes(norm(a.name)))
    r.accountId = (named ?? accs[0])?.id ?? null
  }
  if (due || r.date > t) r.status = r.type === 'receita' ? 'pendente' : 'pendente'
  if (r.cardId) r.status = 'pago'
  r.understood = [
    r.type === 'receita' ? 'receita' : 'despesa',
    r.amount ? 'valor' : '',
    dateSet ? 'data' : '',
    r.paymentMethod ? 'forma de pagamento' : '',
    r.installments > 1 ? 'parcelas' : '',
    r.categoryId ? 'categoria' : '',
  ].filter(Boolean)
  return r
}
