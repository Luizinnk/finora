// Central "Precisa da sua atenção": só as exceções que pedem uma decisão sua.
import type { DataSet, Tx } from './types'
import { addDays, diffDays, today as todayFn } from './format'
import { findDuplicates, unusualExpenses } from './finance'
import { suggestCategory } from './categorize'
import { billMatches, transferPairs } from './reconcile'

export type ReviewKind = 'revisar' | 'sem_categoria' | 'duplicada' | 'incomum' | 'transferencia' | 'conciliar' | 'atrasada'

export interface ReviewItem {
  key: string
  kind: ReviewKind
  title: string
  text: string
  tx: Tx
  other?: Tx
  suggestion?: string | null
}

export const REVIEW_LABEL: Record<ReviewKind, string> = {
  revisar: 'Registrada automaticamente',
  sem_categoria: 'Sem categoria',
  duplicada: 'Possível duplicada',
  incomum: 'Gasto fora do padrão',
  transferencia: 'Transferência entre suas contas?',
  conciliar: 'Conta paga?',
  atrasada: 'Está atrasado',
}

export function reviewItems(data: DataSet, t = todayFn()): ReviewItem[] {
  const ign = new Set(data.profile.settings.reviewIgnored ?? [])
  const out: ReviewItem[] = []
  const seen = new Set<string>()
  // cada movimentação aparece no máximo uma vez; se você mandou ignorar, ela não volta por outro motivo
  const push = (i: ReviewItem) => { if (seen.has(i.tx.id)) return; seen.add(i.tx.id); if (!ign.has(i.key)) out.push(i) }
  const recent = addDays(t, -90)

  for (const x of data.transactions) {
    if (!x.needs_review) continue
    push({ key: `rev:${x.id}`, kind: 'revisar', title: x.description, text: x.review_reason || 'Confira se está tudo certo.', tx: x, suggestion: x.category_id ? null : suggestCategory(x.description, x.type, data) })
  }
  for (const [id, otherId] of findDuplicates(data.transactions, data.profile.settings.ignoredDuplicates)) {
    const tx = data.transactions.find((x) => x.id === id), other = data.transactions.find((x) => x.id === otherId)
    if (tx && other && tx.date >= recent) push({ key: `dup:${[id, otherId].sort().join(':')}`, kind: 'duplicada', title: tx.description, text: 'Parece repetida: mesmo valor, quase na mesma data.', tx, other })
  }
  for (const m of billMatches(data, [...ign])) {
    push({ key: `conta:${m.bill.id}:${m.paid.id}`, kind: 'conciliar', title: m.bill.description, text: m.exact ? 'Achamos um pagamento com o mesmo valor. É esta conta?' : 'Achamos um pagamento parecido. É esta conta?', tx: m.bill, other: m.paid })
  }
  for (const p of transferPairs(data, [...ign])) {
    push({ key: `transf:${p.out.id}:${p.in.id}`, kind: 'transferencia', title: `${p.out.description} → ${p.in.description}`, text: 'Saiu de uma conta sua e entrou em outra. Se for transferência, não é gasto nem ganho.', tx: p.out, other: p.in })
  }
  for (const x of data.transactions) {
    if (seen.has(x.id) || x.category_id || (x.type !== 'despesa' && x.type !== 'receita') || x.date < recent || x.date > t) continue
    push({ key: `cat:${x.id}`, kind: 'sem_categoria', title: x.description, text: 'Escolha uma categoria para os relatórios ficarem certos.', tx: x, suggestion: suggestCategory(x.description, x.type, data) })
  }
  for (const u of unusualExpenses(data, t)) {
    if (seen.has(u.tx.id)) continue
    push({ key: `inc:${u.tx.id}`, kind: 'incomum', title: u.tx.description, text: `Bem acima do normal para essa categoria (costuma ser perto de R$ ${Math.round(u.typical)}). Está certo?`, tx: u.tx })
  }
  for (const x of data.transactions) {
    if (seen.has(x.id) || x.type !== 'despesa' || x.status === 'pago' || x.card_id) continue
    const late = diffDays(x.date, t)
    if (late >= 3 && late <= 60) push({ key: `atraso:${x.id}`, kind: 'atrasada', title: x.description, text: `Venceu há ${late} dias e ainda não foi marcada como paga.`, tx: x })
  }
  const order: ReviewKind[] = ['revisar', 'duplicada', 'conciliar', 'transferencia', 'atrasada', 'sem_categoria', 'incomum']
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.tx.date.localeCompare(a.tx.date))
}
