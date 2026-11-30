// Conciliação: a mesma movimentação vinda de fontes diferentes (notificação, você, extrato,
// banco conectado) conta UMA vez só. Também liga pagamentos às contas que estavam a pagar.
import type { DataSet, Tx, TxType } from './types'
import { diffDays, norm } from './format'

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'para', 'em', 'no', 'na', 'com', 'pix', 'enviado', 'recebido', 'compra', 'pagamento', 'transferencia', 'pag', 'pgto', 'ltda', 'sa', 'me'])
const words = (s: string) => norm(s).replace(/\d+/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w))

/** Semelhança entre descrições (0 a 1), tolerante a "IFOOD *RESTAURANTE" × "iFood". */
export function similarity(a: string, b: string) {
  const A = words(a), B = words(b)
  if (!A.length || !B.length) return 0
  const setB = new Set(B)
  const hit = A.filter((w) => setB.has(w) || B.some((x) => x.startsWith(w) || w.startsWith(x))).length
  return hit / Math.min(A.length, B.length)
}

export interface Candidate {
  type: TxType
  amount: number
  date: string
  description: string
  account_id?: string | null
  card_id?: string | null
  external_id?: string | null
  /** Origem da candidata ('importacao', 'notificacao', 'manual'...). */
  source?: string
}

/**
 * Procura uma movimentação já registrada que seja a mesma da candidata:
 * mesmo tipo e valor, até 1 dia de diferença (3 para extrato), mesma conta/cartão quando os dois sabem,
 * e descrição parecida OU origem diferente (ex.: você anotou "mercado" e o extrato diz "SUPERMERCADO X").
 */
export function findMatch(c: Candidate, txs: Tx[], days = 1): Tx | null {
  if (c.external_id) {
    const same = txs.find((x) => x.external_id && x.external_id === c.external_id)
    if (same) return same
  }
  let best: { tx: Tx; score: number } | null = null
  for (const x of txs) {
    if (x.type !== c.type || Math.abs(x.amount - c.amount) > 0.009) continue
    const dd = Math.abs(diffDays(x.date, c.date))
    if (dd > days) continue
    if (c.account_id && x.account_id && c.account_id !== x.account_id) continue
    if (c.card_id && x.card_id && c.card_id !== x.card_id) continue
    if ((c.card_id && x.account_id && !x.card_id) || (c.account_id && x.card_id && !c.card_id)) continue
    if (x.installment_total && x.installment_no !== 1) continue
    // um extrato não "confirma" duas vezes a mesma movimentação, nem casa com outra linha de extrato
    if (c.source === 'importacao' && (x.confirmed_by === 'extrato' || x.source === 'importacao')) continue
    const sim = similarity(c.description, x.description)
    const score = sim * 2 + (dd === 0 ? 1 : 0) + (c.account_id && x.account_id === c.account_id ? 0.5 : 0)
    // descrição diferente só casa no mesmo dia e vindo de outra fonte (duas compras iguais da mesma fonte são duas compras)
    if (sim < 0.5 && (dd > 0 || (c.source && (x.source ?? 'manual') === c.source))) continue
    if (!best || score > best.score) best = { tx: x, score }
  }
  return best?.tx ?? null
}

/** Pagamentos já feitos que parecem ser uma conta que estava "a pagar". */
export function billMatches(data: DataSet, ignored: string[] = []) {
  const ign = new Set(ignored)
  const bills = data.transactions.filter((x) => (x.type === 'despesa' || x.type === 'receita') && x.status !== 'pago' && !x.card_id)
  const paid = data.transactions.filter((x) => (x.type === 'despesa' || x.type === 'receita') && x.status === 'pago' && !x.installment_group && x.recurrence === 'nenhuma')
  const out: { bill: Tx; paid: Tx; exact: boolean }[] = []
  const used = new Set<string>()
  for (const b of bills) {
    let best: { p: Tx; score: number; exact: boolean } | null = null
    for (const p of paid) {
      if (used.has(p.id) || p.type !== b.type) continue
      const dd = Math.abs(diffDays(b.date, p.date))
      if (dd > 7) continue
      const exact = Math.abs(p.amount - b.amount) <= 0.009
      const close = Math.abs(p.amount - b.amount) / b.amount <= 0.1
      const sim = similarity(b.description, p.description)
      if (!(exact && sim >= 0.5) && !(close && sim >= 0.6) && !(exact && dd <= 2 && p.source !== 'manual')) continue
      const score = sim * 2 + (exact ? 1 : 0) - dd * 0.1
      if (!best || score > best.score) best = { p, score, exact }
    }
    if (best && !ign.has(`conta:${b.id}:${best.p.id}`)) { used.add(best.p.id); out.push({ bill: b, paid: best.p, exact: best.exact }) }
  }
  return out
}

/** Uma saída numa conta + uma entrada de mesmo valor em outra conta sua: provavelmente uma transferência. */
export function transferPairs(data: DataSet, ignored: string[] = []) {
  const ign = new Set(ignored)
  const own = new Set(data.accounts.map((a) => a.id))
  const outs = data.transactions.filter((x) => x.type === 'despesa' && x.status === 'pago' && x.account_id && own.has(x.account_id) && !x.card_id)
  const ins = data.transactions.filter((x) => x.type === 'receita' && x.status === 'pago' && x.account_id && own.has(x.account_id))
  const res: { out: Tx; in: Tx }[] = []
  const used = new Set<string>()
  for (const o of outs) {
    const i = ins.find((x) => !used.has(x.id) && x.account_id !== o.account_id && Math.abs(x.amount - o.amount) <= 0.009 && Math.abs(diffDays(x.date, o.date)) <= 1
      && /(transf|pix|ted|doc|resgate|aplica|deposit)/.test(norm(`${o.description} ${x.description}`)))
    if (i && !ign.has(`transf:${o.id}:${i.id}`)) { used.add(i.id); res.push({ out: o, in: i }) }
  }
  return res
}
