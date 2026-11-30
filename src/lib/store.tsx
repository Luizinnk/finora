import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { OPENED_FROM_RECOVERY_LINK, supabase } from './supabase'
import { DemoRepo, SESSION_GONE, SupabaseRepo, TABLE_KEY, resetDemo, type Repo } from './repo'
import type { DataSet, Profile, TableName, Tx } from './types'
import { buildTransactions, ensureRecurrences, type TxInput } from './txbuild'
import { ruleKey } from './categorize'

type Status = 'loading' | 'signed-out' | 'ready' | 'error'
const MODE_KEY = 'finora:modo'
const HIDE_KEY = 'finora:ocultar'

interface StoreValue {
  status: Status
  recovering: boolean
  endRecovery: () => void
  mode: 'real' | 'demo' | null
  email: string | null
  data: DataSet | null
  error: string | null
  hidden: boolean
  toggleHidden: () => void
  enterDemo: () => void
  exitDemo: () => void
  signOut: () => Promise<void>
  reload: () => Promise<void>
  addTx: (input: TxInput) => Promise<Tx[]>
  updateTx: (id: string, patch: Partial<Tx>) => Promise<void>
  removeTx: (ids: string[]) => Promise<Tx[]>
  /** Volta movimentações excluídas (mesmo id). */
  restoreTx: (rows: Tx[]) => Promise<void>
  updateManyTx: (ids: string[], patch: Partial<Tx>) => Promise<void>
  /** Excluídas nesta sessão (para desfazer). */
  trash: Tx[]
  create: <T>(table: TableName, rows: object[]) => Promise<T[]>
  update: <T>(table: TableName, id: string, patch: object) => Promise<T>
  remove: (table: TableName, ids: string[]) => Promise<void>
  saveProfile: (patch: Partial<Profile>) => Promise<void>
  learn: (description: string, categoryId: string | null) => void
  repo: Repo | null
}

const Ctx = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [mode, setMode] = useState<'real' | 'demo' | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [data, setData] = useState<DataSet | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1')
  // fica guardado na aba: se o app recarregar (versão nova), a tela de nova senha continua
  const RECOVER_KEY = 'finora:recuperando'
  const [trash, setTrash] = useState<Tx[]>([])
  const [recovering, setRecoveringState] = useState(() => sessionStorage.getItem(RECOVER_KEY) === '1')
  const setRecovering = (v: boolean) => { if (v) sessionStorage.setItem(RECOVER_KEY, '1'); else sessionStorage.removeItem(RECOVER_KEY); setRecoveringState(v) }
  const repoRef = useRef<Repo | null>(null)
  const dataRef = useRef<DataSet | null>(null)
  dataRef.current = data

  const loadWith = useCallback(async (repo: Repo) => {
    repoRef.current = repo
    setMode(repo.mode)
    setStatus('loading')
    try {
      let d = await repo.load()
      // recorrências sempre com meses à frente + cobranças automáticas do cartão confirmadas
      const { inserts, confirm } = ensureRecurrences(d)
      if (inserts.length || confirm.length) {
        if (confirm.length) await repo.updateMany('transactions', confirm, { status: 'pago' })
        if (inserts.length) await repo.insert('transactions', inserts.map(({ created_at: _c, ...r }) => { void _c; return r }))
        d = await repo.load()
      }
      setData(d)
      setError(null)
      setStatus('ready')
    } catch (e) {
      if ((e as Error).message === SESSION_GONE) { repoRef.current = null; setData(null); setMode(null); setStatus('signed-out'); return }
      setError((e as Error).message)
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    let alive = true
    const boot = async () => {
      if (localStorage.getItem(MODE_KEY) === 'demo' && !OPENED_FROM_RECOVERY_LINK) { await loadWith(new DemoRepo()); return }
      const { data: s } = await supabase.auth.getSession()
      if (!alive) return
      if (s.session) {
        // garante a tela de nova senha mesmo se o aviso PASSWORD_RECOVERY chegar antes do listener
        if (OPENED_FROM_RECOVERY_LINK) { localStorage.removeItem(MODE_KEY); setRecovering(true) }
        setEmail(s.session.user.email ?? null)
        await loadWith(new SupabaseRepo(s.session.user.id))
      }
      else { setRecovering(false); setStatus('signed-out') }
    }
    boot()
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') { localStorage.removeItem(MODE_KEY); setRecovering(true) }
      if (localStorage.getItem(MODE_KEY) === 'demo') return
      if ((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session && repoRef.current?.mode !== 'real') {
        setEmail(session.user.email ?? null)
        loadWith(new SupabaseRepo(session.user.id))
      }
      if (event === 'SIGNED_OUT') { setRecovering(false); repoRef.current = null; setData(null); setMode(null); setStatus('signed-out') }
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadWith])

  const reload = useCallback(async () => { if (repoRef.current) await loadWith(repoRef.current) }, [loadWith])

  const enterDemo = () => { localStorage.setItem(MODE_KEY, 'demo'); resetDemo(); loadWith(new DemoRepo(true)) }
  const exitDemo = () => {
    localStorage.removeItem(MODE_KEY)
    repoRef.current = null
    setData(null)
    setMode(null)
    supabase.auth.getSession().then(({ data: s }) => {
      if (s.session) loadWith(new SupabaseRepo(s.session.user.id))
      else setStatus('signed-out')
    })
  }
  const signOut = async () => {
    if (mode === 'demo') { exitDemo(); return }
    await supabase.auth.signOut()
  }
  const toggleHidden = () => setHidden((h) => { localStorage.setItem(HIDE_KEY, h ? '0' : '1'); return !h })

  const patchData = (fn: (d: DataSet) => DataSet) => setData((d) => (d ? fn(d) : d))

  const create = async <T,>(table: TableName, rows: object[]) => {
    const created = await repoRef.current!.insert<T>(table, rows)
    const key = TABLE_KEY[table]
    patchData((d) => ({ ...d, [key]: [...(d[key] as object[]), ...(created as object[])] }))
    return created
  }
  const update = async <T,>(table: TableName, id: string, patch: object) => {
    const row = await repoRef.current!.update<T>(table, id, patch)
    const key = TABLE_KEY[table]
    patchData((d) => ({ ...d, [key]: (d[key] as { id: string }[]).map((r) => (r.id === id ? row : r)) }))
    return row
  }
  const remove = async (table: TableName, ids: string[]) => {
    await repoRef.current!.remove(table, ids)
    if (table === 'transactions' || table === 'goal_allocations' || table === 'budgets' || table === 'category_rules') {
      const set = new Set(ids)
      const key = TABLE_KEY[table]
      patchData((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((r) => !set.has(r.id)) }))
    } else await reload() // contas, cartões, categorias e metas têm efeitos em cascata
  }

  const learn = (description: string, categoryId: string | null) => {
    if (!categoryId || !repoRef.current || !dataRef.current) return
    const key = ruleKey(description)
    if (!key) return
    const existing = dataRef.current.rules.find((r) => r.pattern === key)
    if (existing?.category_id === categoryId && existing.hits > 3) return
    const hits = existing?.category_id === categoryId ? existing.hits + 1 : 1
    repoRef.current.upsertRule(key, categoryId, hits).then(() => {
      patchData((d) => ({
        ...d,
        rules: existing ? d.rules.map((r) => (r.pattern === key ? { ...r, category_id: categoryId, hits } : r)) : [...d.rules, { id: key, pattern: key, category_id: categoryId, hits }],
      }))
    }).catch(() => { /* aprendizado é opcional */ })
  }

  const addTx = async (input: TxInput) => {
    const rows = buildTransactions(input, dataRef.current!)
    const created = await create<Tx>('transactions', rows.map(({ created_at: _c, ...r }) => { void _c; return r }))
    learn(input.description, input.category_id)
    patchData((d) => ({ ...d, transactions: [...d.transactions].sort((a, b) => a.date.localeCompare(b.date)) }))
    return created
  }
  const updateTx = async (id: string, patch: Partial<Tx>) => {
    await update<Tx>('transactions', id, patch)
    if (patch.category_id && patch.description) learn(patch.description, patch.category_id)
  }
  const removeTx = async (ids: string[]) => {
    const set = new Set(ids)
    const rows = (dataRef.current?.transactions ?? []).filter((x) => set.has(x.id))
    await remove('transactions', ids)
    setTrash((t) => [...rows, ...t].slice(0, 300))
    return rows
  }
  const restoreTx = async (rows: Tx[]) => {
    if (!rows.length) return
    const clean = rows.map(({ created_at: _c, ...r }) => { void _c; return r })
    const created = await repoRef.current!.insert<Tx>('transactions', clean)
    const ids = new Set(created.map((c) => c.id))
    setTrash((t) => t.filter((x) => !ids.has(x.id)))
    patchData((d) => ({ ...d, transactions: [...d.transactions.filter((x) => !ids.has(x.id)), ...created].sort((a, b) => a.date.localeCompare(b.date)) }))
  }
  const updateManyTx = async (ids: string[], patch: Partial<Tx>) => {
    await repoRef.current!.updateMany('transactions', ids, patch)
    const set = new Set(ids)
    patchData((d) => ({ ...d, transactions: d.transactions.map((x) => (set.has(x.id) ? { ...x, ...patch } : x)) }))
  }

  const saveProfile = async (patch: Partial<Profile>) => {
    const p = await repoRef.current!.saveProfile(patch)
    patchData((d) => ({ ...d, profile: p }))
  }

  const value: StoreValue = {
    status, recovering, endRecovery: () => setRecovering(false), mode, email, data, error, hidden, toggleHidden, enterDemo, exitDemo, signOut, reload,
    addTx, updateTx, removeTx, restoreTx, updateManyTx, trash, create, update, remove, saveProfile, learn, repo: repoRef.current,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore fora do StoreProvider')
  return v
}
/** Atalho para páginas que só renderizam com dados carregados. */
export function useData() {
  const s = useStore()
  return { ...s, data: s.data! }
}

export const fail = (e: unknown) => toast.error((e as Error)?.message || 'Algo deu errado. Tente de novo.')
