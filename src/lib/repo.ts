// Acesso aos dados: Supabase (modo real) ou memória local (modo demonstração).
import { supabase } from './supabase'
import type { DataSet, Profile, TableName } from './types'
import { DEFAULT_CATEGORIES } from './defaults'
import { buildDemo } from './demo'
import { uid } from './format'

export const TABLE_KEY: Record<TableName, keyof Omit<DataSet, 'profile'>> = {
  accounts: 'accounts', cards: 'cards', categories: 'categories', goals: 'goals', goal_allocations: 'allocations',
  transactions: 'transactions', budgets: 'budgets', category_rules: 'rules', debts: 'debts',
}
const NUMERIC = ['opening_balance', 'limit_amount', 'target', 'amount', 'monthly_income', 'safety_margin_pct', 'amount_total', 'monthly_payment', 'interest_month']
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fixNums = <T>(row: any): T => {
  for (const k of NUMERIC) if (k in row && row[k] != null) row[k] = Number(row[k])
  return row as T
}

export const SESSION_GONE = 'SESSAO_INVALIDA'

export interface Repo {
  mode: 'real' | 'demo'
  load(): Promise<DataSet>
  insert<T>(table: TableName, rows: object[]): Promise<T[]>
  update<T>(table: TableName, id: string, patch: object): Promise<T>
  remove(table: TableName, ids: string[]): Promise<void>
  updateMany(table: TableName, ids: string[], patch: object): Promise<void>
  upsertRule(pattern: string, categoryId: string, hits: number): Promise<unknown>
  saveProfile(patch: Partial<Profile>): Promise<Profile>
  deleteAllData(): Promise<void>
  deleteAccount(): Promise<void>
}

const errMsg = (e: { message?: string } | null) => (e?.message?.includes('Failed to fetch') ? 'Sem conexão com o servidor. Verifique a internet.' : e?.message || 'Erro desconhecido')

export class SupabaseRepo implements Repo {
  mode = 'real' as const
  private userId: string
  constructor(userId: string) { this.userId = userId }

  async load(): Promise<DataSet> {
    const one = async (table: string, order = 'created_at') => {
      const out: object[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select('*').order(order, { ascending: true }).range(from, from + 999)
        if (error) throw new Error(errMsg(error))
        out.push(...data)
        if (data.length < 1000) break
      }
      return out.map((r) => fixNums(r))
    }
    const [{ data: profile, error: pe }, accounts, cards, categories, goals, allocations, transactions, budgets, rules, debts] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', this.userId).maybeSingle(),
      one('accounts'), one('cards'), one('categories'), one('goals'), one('goal_allocations'), one('transactions'), one('budgets'), one('category_rules', 'updated_at'), one('debts'),
    ])
    if (pe) throw new Error(errMsg(pe))
    // Sessão de uma conta que não existe mais (ex.: excluída em outro aparelho): volta para o login.
    if (!profile) { await supabase.auth.signOut(); throw new Error(SESSION_GONE) }
    return {
      profile: fixNums<Profile>(profile), accounts, cards, categories, goals, allocations, budgets, rules, debts,
      transactions: (transactions as DataSet['transactions']).sort((a, b) => a.date.localeCompare(b.date)),
    } as DataSet
  }

  async insert<T>(table: TableName, rows: object[]): Promise<T[]> {
    const out: T[] = []
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await supabase.from(table).insert(rows.slice(i, i + 500)).select()
      if (error) throw new Error(errMsg(error))
      out.push(...data.map((r) => fixNums<T>(r)))
    }
    return out
  }

  async update<T>(table: TableName, id: string, patch: object): Promise<T> {
    const { data, error } = await supabase.from(table).update(patch).eq('id', id).select().single()
    if (error) throw new Error(errMsg(error))
    return fixNums<T>(data)
  }

  async remove(table: TableName, ids: string[]) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from(table).delete().in('id', ids.slice(i, i + 200))
      if (error) throw new Error(errMsg(error))
    }
  }

  async updateMany(table: TableName, ids: string[], patch: object) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from(table).update(patch).in('id', ids.slice(i, i + 200))
      if (error) throw new Error(errMsg(error))
    }
  }

  async upsertRule(pattern: string, categoryId: string, hits: number) {
    const { data, error } = await supabase.from('category_rules')
      .upsert({ pattern, category_id: categoryId, hits, updated_at: new Date().toISOString() }, { onConflict: 'user_id,pattern' }).select().single()
    if (error) throw new Error(errMsg(error))
    return data
  }

  async saveProfile(patch: Partial<Profile>) {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', this.userId).select().single()
    if (error) throw new Error(errMsg(error))
    return fixNums<Profile>(data)
  }

  /** Apaga os comprovantes guardados (o banco não apaga arquivos sozinho). */
  private async deleteReceipts() {
    for (;;) {
      const { data, error } = await supabase.storage.from('comprovantes').list(this.userId, { limit: 100 })
      if (error || !data?.length) return
      await supabase.storage.from('comprovantes').remove(data.map((f) => `${this.userId}/${f.name}`))
      if (data.length < 100) return
    }
  }

  async deleteAllData() {
    await this.deleteReceipts()
    for (const t of ['transactions', 'goal_allocations', 'budgets', 'category_rules', 'goals', 'debts', 'cards', 'accounts', 'categories', 'automation_devices', 'notification_events', 'transaction_history']) {
      const { error } = await supabase.from(t).delete().eq('user_id', this.userId)
      if (error) throw new Error(errMsg(error))
    }
    // recria as categorias padrão e volta para a configuração inicial
    for (const [name, kind, icon, subs] of DEFAULT_CATEGORIES) {
      const { data, error } = await supabase.from('categories').insert({ name, kind, icon }).select().single()
      if (error) throw new Error(errMsg(error))
      if (subs.length) {
        const { error: e2 } = await supabase.from('categories').insert(subs.map((s) => ({ name: s, kind, icon, parent_id: data.id })))
        if (e2) throw new Error(errMsg(e2))
      }
    }
    await this.saveProfile({ onboarded: false })
  }

  async deleteAccount() {
    await this.deleteReceipts()
    const { error } = await supabase.rpc('delete_my_account')
    if (error) throw new Error(errMsg(error))
    await supabase.auth.signOut()
  }
}

const DEMO_KEY = 'finora:demo'
export class DemoRepo implements Repo {
  mode = 'demo' as const
  private data: DataSet
  constructor(fresh = false) {
    const saved = !fresh && localStorage.getItem(DEMO_KEY)
    this.data = saved ? JSON.parse(saved) : buildDemo()
    this.persist()
  }
  private persist() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(this.data)) } catch { /* sem espaço */ } }
  async load() { return structuredClone(this.data) }
  async insert<T>(table: TableName, rows: object[]): Promise<T[]> {
    const key = TABLE_KEY[table]
    const created = rows.map((r) => ({ id: uid(), created_at: new Date().toISOString(), ...r }))
    ;(this.data[key] as object[]).push(...created)
    this.persist()
    return structuredClone(created) as T[]
  }
  async update<T>(table: TableName, id: string, patch: object): Promise<T> {
    const list = this.data[TABLE_KEY[table]] as { id: string }[]
    const i = list.findIndex((r) => r.id === id)
    if (i < 0) throw new Error('Registro não encontrado.')
    list[i] = { ...list[i], ...patch }
    this.persist()
    return structuredClone(list[i]) as T
  }
  async remove(table: TableName, ids: string[]) {
    const key = TABLE_KEY[table]
    const set = new Set(ids)
    ;(this.data[key] as { id: string }[]) = (this.data[key] as { id: string }[]).filter((r) => !set.has(r.id))
    if (table === 'goals') this.data.allocations = this.data.allocations.filter((a) => !set.has(a.goal_id))
    this.persist()
  }
  async updateMany(table: TableName, ids: string[], patch: object) {
    const set = new Set(ids)
    for (const r of this.data[TABLE_KEY[table]] as { id: string }[]) if (set.has(r.id)) Object.assign(r, patch)
    this.persist()
  }
  async upsertRule(pattern: string, categoryId: string, hits: number) {
    const r = this.data.rules.find((x) => x.pattern === pattern)
    if (r) Object.assign(r, { category_id: categoryId, hits })
    else this.data.rules.push({ id: uid(), pattern, category_id: categoryId, hits })
    this.persist()
    return this.data.rules.find((x) => x.pattern === pattern)
  }
  async saveProfile(patch: Partial<Profile>) {
    this.data.profile = { ...this.data.profile, ...patch }
    this.persist()
    return structuredClone(this.data.profile)
  }
  async deleteAllData() { this.data = buildDemo(); this.persist() }
  async deleteAccount() { localStorage.removeItem(DEMO_KEY) }
}
export const resetDemo = () => localStorage.removeItem(DEMO_KEY)
