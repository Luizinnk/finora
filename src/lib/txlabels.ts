// Textos simples para tipo e situação das movimentações.
import type { Tx } from './types'
import type { Cats } from './finance'
import { norm } from './format'

export type Kind = 'entrada' | 'saida' | 'transferencia' | 'fatura' | 'estorno'

/** Estorno = dinheiro de volta (no cartão ou na categoria Reembolsos). */
export function kindOf(x: Tx, idx?: Cats): Kind {
  if (x.type === 'transferencia') return 'transferencia'
  if (x.type === 'pagamento_fatura') return 'fatura'
  if (x.type === 'despesa') return 'saida'
  if (x.card_id || (idx && norm(idx.root(x.category_id)?.name) === 'reembolsos')) return 'estorno'
  return 'entrada'
}
export const KIND_TEXT: Record<Kind, string> = { entrada: 'Entrada', saida: 'Saída', transferencia: 'Transferência', fatura: 'Pagamento de fatura', estorno: 'Estorno' }
export const kindLabel = (x: Tx, idx?: Cats) => KIND_TEXT[kindOf(x, idx)]
export const txDir = (x: Tx): 'in' | 'out' | 'neutral' => (x.type === 'receita' ? 'in' : x.type === 'despesa' ? 'out' : 'neutral')
export function statusLabel(x: Tx) {
  if (x.status === 'pago') return x.type === 'receita' ? 'Recebido' : x.type === 'transferencia' ? 'Feita' : 'Pago'
  if (x.status === 'pendente') return x.type === 'receita' ? 'Para receber' : 'Para pagar'
  return 'Previsto'
}
/** "Nubank" → "Cartão Nubank"; "Cartão Nubank" fica igual. */
export const cardLabel = (name?: string | null) => (!name ? 'Cartão' : /^cart[aã]o/i.test(name) ? name : `Cartão ${name}`)
