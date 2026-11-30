import type { Account, Card, Category, DataSet, Tx } from '../types'
import { DEFAULT_CATEGORIES } from '../defaults'

let n = 0
export const id = () => `id-${++n}`

export function categories(): Category[] {
  const out: Category[] = []
  for (const [name, kind, icon, subs] of DEFAULT_CATEGORIES) {
    const root: Category = { id: id(), name, kind, icon, parent_id: null }
    out.push(root, ...subs.map((s) => ({ id: id(), name: s, kind, icon, parent_id: root.id })))
  }
  return out
}
export const catId = (cats: Category[], path: string) => {
  const [p, s] = path.split(' › ')
  const root = cats.find((c) => !c.parent_id && c.name === p)!
  return s ? cats.find((c) => c.parent_id === root.id && c.name === s)!.id : root.id
}

export function tx(p: Partial<Tx> & Pick<Tx, 'type' | 'amount' | 'date'>): Tx {
  return {
    id: id(), description: 'Teste', category_id: null, account_id: null, to_account_id: null, card_id: null, invoice_month: null,
    payment_method: 'pix', status: 'pago', installment_group: null, installment_no: null, installment_total: null,
    recurrence: 'nenhuma', recurrence_group: null, notes: null, import_hash: null, source: 'manual', ...p,
  }
}

export function dataset(p: Partial<DataSet> = {}): DataSet {
  return {
    profile: { id: 'u', display_name: 'Teste', income_type: 'fixa', monthly_income: 5000, safety_margin_pct: 10, emergency_months: 6, budget_split: { essencial: 50, estilo: 30, poupanca: 20 }, settings: {}, onboarded: true },
    accounts: [], cards: [], categories: categories(), goals: [], allocations: [], transactions: [], budgets: [], rules: [], debts: [], ...p,
  }
}
export const account = (name: string, opening = 0, kind: Account['kind'] = 'corrente'): Account => ({ id: id(), name, kind, scope: 'pessoal', opening_balance: opening, archived: false } as Account)
export const card = (name: string, closing = 3, due = 10): Card => ({ id: id(), name, limit_amount: 5000, closing_day: closing, due_day: due, pay_account_id: null, archived: false })
