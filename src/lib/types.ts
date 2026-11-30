// Tipos do domínio financeiro do FINORA (espelham as tabelas do Supabase).

export type TxType = 'receita' | 'despesa' | 'transferencia' | 'pagamento_fatura'
export type TxStatus = 'pago' | 'pendente' | 'previsto'
export type PayMethod = 'pix' | 'debito' | 'credito' | 'dinheiro' | 'boleto' | 'transferencia' | 'outro'
export type Recurrence = 'nenhuma' | 'semanal' | 'mensal' | 'anual'
export type CatKind = 'essencial' | 'estilo' | 'receita' | 'investimento'
export type AccountKind = 'corrente' | 'poupanca' | 'carteira_digital' | 'dinheiro' | 'investimento'

export interface NotifyPrefs {
  bills: boolean
  budget: boolean
  subscriptions: boolean
  projection: boolean
  goals: boolean
  reports: boolean
}

export interface Settings {
  hideValues?: boolean
  theme?: 'light' | 'dark' | 'system'
  notify?: Partial<NotifyPrefs>
  systemNotifications?: boolean
  ignoredDuplicates?: string[]
}

export interface Profile {
  id: string
  display_name: string | null
  income_type: 'fixa' | 'variavel'
  monthly_income: number
  safety_margin_pct: number
  emergency_months: number
  budget_split: { essencial: number; estilo: number; poupanca: number }
  settings: Settings
  onboarded: boolean
}

export interface Account {
  id: string
  name: string
  kind: AccountKind
  scope: 'pessoal' | 'profissional'
  opening_balance: number
  archived: boolean
  created_at?: string
}

export interface Card {
  id: string
  name: string
  limit_amount: number
  closing_day: number
  due_day: number
  pay_account_id: string | null
  archived: boolean
}

export interface Category {
  id: string
  name: string
  parent_id: string | null
  kind: CatKind
  icon: string | null
}

export interface Goal {
  id: string
  name: string
  icon: string | null
  target: number
  deadline: string | null
  is_emergency: boolean
  archived: boolean
  created_at?: string
}

export interface GoalAllocation {
  id: string
  goal_id: string
  amount: number
  date: string
  note: string | null
}

export interface Tx {
  id: string
  type: TxType
  description: string
  amount: number
  date: string
  category_id: string | null
  account_id: string | null
  to_account_id: string | null
  card_id: string | null
  invoice_month: string | null
  payment_method: PayMethod | null
  status: TxStatus
  installment_group: string | null
  installment_no: number | null
  installment_total: number | null
  recurrence: Recurrence
  recurrence_group: string | null
  notes: string | null
  import_hash: string | null
  created_at?: string
}

export interface Budget {
  id: string
  category_id: string
  amount: number
  month: string | null
}

export interface Rule {
  id: string
  pattern: string
  category_id: string
  hits: number
}

export interface DataSet {
  profile: Profile
  accounts: Account[]
  cards: Card[]
  categories: Category[]
  goals: Goal[]
  allocations: GoalAllocation[]
  transactions: Tx[]
  budgets: Budget[]
  rules: Rule[]
}

export type TableName = 'accounts' | 'cards' | 'categories' | 'goals' | 'goal_allocations' | 'transactions' | 'budgets' | 'category_rules'

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Poupança',
  carteira_digital: 'Carteira digital',
  dinheiro: 'Dinheiro físico',
  investimento: 'Investimentos',
}

export const PAY_LABEL: Record<PayMethod, string> = {
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
  dinheiro: 'Dinheiro',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  outro: 'Outro',
}

export const STATUS_LABEL: Record<TxStatus, string> = { pago: 'Pago', pendente: 'Pendente', previsto: 'Previsto' }
export const KIND_LABEL: Record<CatKind, string> = {
  essencial: 'Essencial',
  estilo: 'Estilo de vida',
  receita: 'Receita',
  investimento: 'Investimento',
}
