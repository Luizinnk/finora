import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Copy, Plus, Receipt, Search, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { catIndex, catLabel, findDuplicates } from '@/lib/finance'
import { addMonths, cap, fmtMonth, monthEnd, monthStart, norm, sum, today, weekday, fmtDayMonth } from '@/lib/format'
import type { Tx } from '@/lib/types'
import { PAY_LABEL } from '@/lib/types'
import { CatIcon, EmptyState, Money, NSelect, PageHeader } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTxDialog } from '@/components/TxDialog'
import { ImportDialog } from '@/components/ImportDialog'
import { useActions } from '@/components/actions'
import { cn } from '@/lib/utils'

export function Transactions() {
  const { data, removeTx, saveProfile } = useData()
  const { openTx, openQuick } = useTxDialog()
  const { markPaid } = useActions()
  const [params, setParams] = useSearchParams()
  const [month, setMonth] = useState(monthStart(today()))
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [cat, setCat] = useState('')
  const [src, setSrc] = useState('')
  const [onlyDup, setOnlyDup] = useState(false)
  const [limit, setLimit] = useState(150)
  const [del, setDel] = useState<Tx | null>(null)
  const importOpen = params.get('importar') === '1'
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const dups = useMemo(() => findDuplicates(data.transactions, data.profile.settings.ignoredDuplicates), [data])

  const list = useMemo(() => {
    const qq = norm(q)
    const from = monthStart(month), to = monthEnd(month)
    return data.transactions.filter((x) => {
      if (!all && (x.date < from || x.date > to)) return false
      if (type && x.type !== type) return false
      if (status && x.status !== status) return false
      if (cat && x.category_id !== cat && idx.root(x.category_id)?.id !== cat) return false
      if (src && x.account_id !== src && x.card_id !== src && x.to_account_id !== src) return false
      if (onlyDup && !dups.has(x.id)) return false
      if (qq && !norm(`${x.description} ${catLabel(x.category_id, idx)} ${x.amount.toFixed(2).replace('.', ',')}`).includes(qq)) return false
      return true
    }).sort((a, b) => b.date.localeCompare(a.date))
  }, [data.transactions, month, all, q, type, status, cat, src, onlyDup, dups, idx])

  const income = sum(list.filter((x) => x.type === 'receita' && x.status !== 'previsto').map((x) => x.amount))
  const expense = sum(list.filter((x) => x.type === 'despesa' && x.status !== 'previsto').map((x) => x.amount))
  const groups = useMemo(() => {
    const m = new Map<string, Tx[]>()
    for (const x of list.slice(0, limit)) m.set(x.date, [...(m.get(x.date) ?? []), x])
    return [...m.entries()]
  }, [list, limit])
  const where = (x: Tx) => x.card_id ? data.cards.find((c) => c.id === x.card_id)?.name : data.accounts.find((a) => a.id === x.account_id)?.name

  const remove = async (x: Tx, scope: 'one' | 'group') => {
    const ids = scope === 'group' ? data.transactions.filter((o) => (x.installment_group && o.installment_group === x.installment_group) || (x.recurrence_group && o.recurrence_group === x.recurrence_group && o.date >= x.date)).map((o) => o.id) : [x.id]
    setDel(null)
    try { await removeTx(ids); toast.success(ids.length > 1 ? `${ids.length} lançamentos excluídos.` : 'Movimentação excluída.') } catch (e) { fail(e) }
  }
  const notDup = async (x: Tx) => {
    const other = dups.get(x.id)
    if (!other) return
    const pair = [x.id, other].sort().join(':')
    try { await saveProfile({ settings: { ...data.profile.settings, ignoredDuplicates: [...(data.profile.settings.ignoredDuplicates ?? []), pair] } }); toast.success('Ok, não é duplicada.') } catch (e) { fail(e) }
  }

  return (
    <>
      <PageHeader title="Movimentações" subtitle="Receitas, despesas, transferências e pagamentos de fatura."
        actions={<><Button variant="outline" onClick={() => setParams({ importar: '1' })}><Upload /> Importar</Button><Button onClick={openQuick}><Plus /> Registrar</Button></>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border">
          <Button variant="ghost" size="icon" onClick={() => { setAll(false); setMonth(addMonths(month, -1)) }} aria-label="Mês anterior"><ChevronLeft /></Button>
          <button onClick={() => setAll(!all)} className="min-w-36 px-2 text-sm font-medium" title="Alternar entre o mês e todo o período">{all ? 'Todo o período' : cap(fmtMonth(month))}</button>
          <Button variant="ghost" size="icon" onClick={() => { setAll(false); setMonth(addMonths(month, 1)) }} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar descrição, categoria ou valor" className="pl-8" aria-label="Buscar" />
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <NSelect value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo"><option value="">Todos os tipos</option><option value="despesa">Despesas</option><option value="receita">Receitas</option><option value="transferencia">Transferências</option><option value="pagamento_fatura">Pagamentos de fatura</option></NSelect>
        <NSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação"><option value="">Qualquer situação</option><option value="pago">Pagos/recebidos</option><option value="pendente">Pendentes</option><option value="previsto">Previstos</option></NSelect>
        <NSelect value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria"><option value="">Todas as categorias</option>{data.categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NSelect>
        <NSelect value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Conta ou cartão"><option value="">Contas e cartões</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}{data.cards.map((c) => <option key={c.id} value={c.id}>Cartão · {c.name}</option>)}</NSelect>
        <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-1"><input type="checkbox" checked={onlyDup} onChange={(e) => setOnlyDup(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Possíveis duplicadas ({dups.size})</label>
      </div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        <span>{list.length} {list.length === 1 ? 'movimentação' : 'movimentações'}</span>
        <span>Receitas <Money value={income} className="font-medium text-foreground" /></span>
        <span>Despesas <Money value={expense} className="font-medium text-foreground" /></span>
        <span>Saldo <Money value={income - expense} tone="auto" className="font-medium" /></span>
      </div>

      {!list.length ? (
        <EmptyState icon={Receipt} title="Nada por aqui" text={data.transactions.length ? 'Nenhuma movimentação com esses filtros.' : 'Registre seu primeiro gasto ou importe um extrato do banco.'}
          action={!data.transactions.length && <Button onClick={openQuick}><Plus /> Registrar</Button>} />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          {groups.map(([date, items]) => (
            <div key={date}>
              <div className="flex justify-between border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground"><span>{weekday(date)}, {fmtDayMonth(date)}</span></div>
              <ul className="divide-y">
                {items.map((x) => {
                  const c = idx.byId.get(x.category_id ?? '')
                  const isDup = dups.has(x.id)
                  const sign = x.type === 'receita' ? 1 : x.type === 'despesa' ? -1 : 0
                  return (
                    <li key={x.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/30">
                      <button onClick={() => openTx({ id: x.id })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full bg-muted', x.type === 'receita' && 'bg-accent text-accent-foreground')}>
                          {x.type === 'transferencia' || x.type === 'pagamento_fatura' ? <ArrowLeftRight className="size-4" /> : <CatIcon icon={c?.icon ?? idx.root(x.category_id)?.icon} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{x.description}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {x.type === 'transferencia' ? `${where(x)} → ${data.accounts.find((a) => a.id === x.to_account_id)?.name}` : x.type === 'pagamento_fatura' ? `${data.accounts.find((a) => a.id === x.account_id)?.name} → ${data.cards.find((cc) => cc.id === x.card_id)?.name}` : `${catLabel(x.category_id, idx)} · ${where(x) ?? 'sem conta'}${x.payment_method && !x.card_id ? ` · ${PAY_LABEL[x.payment_method]}` : ''}`}
                          </span>
                        </span>
                      </button>
                      <span className="hidden gap-1 sm:flex">
                        {x.status !== 'pago' && <span className={cn('rounded-full px-2 py-0.5 text-[11px]', x.status === 'pendente' ? 'bg-warning/20 text-warning-ink' : 'bg-muted text-muted-foreground')}>{x.status === 'pendente' ? (x.type === 'receita' ? 'a receber' : 'a pagar') : 'previsto'}</span>}
                        {x.recurrence !== 'nenhuma' && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">recorrente</span>}
                        {isDup && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-negative">duplicada?</span>}
                      </span>
                      <Money value={sign ? sign * x.amount : x.amount} tone={sign > 0 ? 'pos' : undefined} className={cn('text-sm font-semibold', !sign && 'text-muted-foreground')} />
                      <span className="flex opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                        {x.status !== 'pago' && (x.type === 'despesa' || x.type === 'receita') && <Button variant="ghost" size="icon-sm" onClick={() => markPaid(x)} title={x.type === 'receita' ? 'Marcar como recebido' : 'Marcar como pago'}><Check /></Button>}
                        {isDup && <Button variant="ghost" size="icon-sm" onClick={() => notDup(x)} title="Não é duplicada"><Copy /></Button>}
                        <Button variant="ghost" size="icon-sm" onClick={() => (x.installment_group || x.recurrence_group ? setDel(x) : remove(x, 'one'))} title="Excluir" aria-label="Excluir"><Trash2 /></Button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {list.length > limit && <div className="p-3 text-center"><Button variant="ghost" onClick={() => setLimit(limit + 150)}>Mostrar mais</Button></div>}
        </div>
      )}

      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {del?.installment_group ? 'parcela' : 'lançamento recorrente'}</DialogTitle>
            <DialogDescription>{del?.installment_group ? 'Esta movimentação faz parte de uma compra parcelada.' : 'Esta movimentação se repete. Excluir todas apaga esta e as próximas.'}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => del && remove(del, 'one')}>Só esta</Button>
            <Button variant="destructive" onClick={() => del && remove(del, 'group')}>{del?.installment_group ? 'Todas as parcelas' : 'Esta e as próximas'}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <ImportDialog open={importOpen} onClose={() => setParams({})} />
    </>
  )
}
