import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ArrowUpDown, Check, CheckSquare, ChevronLeft, ChevronRight, Columns3, Download, FileSpreadsheet, FileText, Filter, Paperclip, Plus, Receipt, RotateCcw, Search, Square, Trash2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { supabase } from '@/lib/supabase'
import { catIndex, catLabel, findDuplicates, invoiceDates, invoiceMonthFor } from '@/lib/finance'
import { addDays, addMonths, cap, fmtDate, fmtDayMonth, fmtMonth, monthEnd, monthStart, norm, parseMoney, parts, sum, today, weekday } from '@/lib/format'
import { PAY_LABEL, SOURCE_LABEL, type PayMethod, type Tx, type TxSource, type TxStatus } from '@/lib/types'
import { EmptyState, Flow, Money, NSelect, PageHeader } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useTxDialog } from '@/components/TxDialog'
import { ImportDialog } from '@/components/ImportDialog'
import { TxDetails } from '@/components/TxDetails'
import { useRuleOffer } from '@/components/rules'
import { KIND_TEXT, cardLabel, kindOf, statusLabel, txDir, type Kind } from '@/lib/txlabels'
import { toCSV, toPDF, toXLSX, type Cell } from '@/lib/exporter'
import { paidPatch } from '@/lib/txbuild'
import { cn } from '@/lib/utils'

type Col = 'data' | 'hora' | 'descricao' | 'tipo' | 'categoria' | 'subcategoria' | 'conta' | 'forma' | 'valor' | 'parcela' | 'vencimento' | 'situacao' | 'origem' | 'obs' | 'comprovante'
const COLS: { id: Col; label: string; essential?: boolean }[] = [
  { id: 'data', label: 'Data', essential: true }, { id: 'hora', label: 'Horário' }, { id: 'descricao', label: 'Descrição', essential: true },
  { id: 'tipo', label: 'Tipo' }, { id: 'categoria', label: 'Categoria', essential: true }, { id: 'subcategoria', label: 'Subcategoria' },
  { id: 'conta', label: 'Banco ou carteira', essential: true }, { id: 'forma', label: 'Forma de pagamento' }, { id: 'valor', label: 'Valor', essential: true },
  { id: 'parcela', label: 'Parcelamento' }, { id: 'vencimento', label: 'Vencimento' }, { id: 'situacao', label: 'Situação', essential: true },
  { id: 'origem', label: 'Origem do registro' }, { id: 'obs', label: 'Observações' }, { id: 'comprovante', label: 'Comprovante' },
]
const COLS_KEY = 'finora:extrato:colunas'
type Group = 'nenhum' | 'dia' | 'semana' | 'mes' | 'categoria'
type Period = { mode: 'mes'; month: string } | { mode: 'tudo' } | { mode: 'intervalo'; from: string; to: string }

export function Extrato() {
  const { data, mode, updateTx, removeTx, restoreTx, updateManyTx, trash } = useData()
  const { openQuick } = useTxDialog()
  const offerRule = useRuleOffer()
  const [params, setParams] = useSearchParams()
  const t = today()
  const [period, setPeriod] = useState<Period>({ mode: 'mes', month: monthStart(t) })
  const [q, setQ] = useState(params.get('q') ?? '')
  const [kind, setKind] = useState<'' | Kind>('')
  const [src, setSrc] = useState('')
  const [cat, setCat] = useState(params.get('categoria') ?? '')
  const [method, setMethod] = useState('')
  const [status, setStatus] = useState('')
  const [origin, setOrigin] = useState('')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [onlyReview, setOnlyReview] = useState(false)
  const [onlyDup, setOnlyDup] = useState(false)
  const [group, setGroup] = useState<Group>('dia')
  const [sort, setSort] = useState<{ col: Col; dir: 1 | -1 }>({ col: 'data', dir: -1 })
  const [cols, setCols] = useState<Col[]>(() => { try { return JSON.parse(localStorage.getItem(COLS_KEY) || '') } catch { return COLS.filter((c) => c.essential).map((c) => c.id) } })
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [selecting, setSelecting] = useState(false)
  const [edit, setEdit] = useState<{ id: string; col: Col } | null>(null)
  const [details, setDetails] = useState<string | null>(null)
  const [limit, setLimit] = useState(200)
  const [trashOpen, setTrashOpen] = useState(false)
  const importOpen = params.get('importar') === '1'
  useEffect(() => { localStorage.setItem(COLS_KEY, JSON.stringify(cols)) }, [cols])
  useEffect(() => { const m = params.get('mes'); if (m) setPeriod({ mode: 'mes', month: monthStart(m) }) }, [params])

  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const dups = useMemo(() => findDuplicates(data.transactions, data.profile.settings.ignoredDuplicates), [data])
  const accName = (id: string | null) => data.accounts.find((a) => a.id === id)?.name
  const cardName = (id: string | null) => data.cards.find((c) => c.id === id)?.name
  const where = (x: Tx) => x.type === 'transferencia' ? `${accName(x.account_id) ?? '—'} → ${accName(x.to_account_id) ?? '—'}` : x.card_id ? cardLabel(cardName(x.card_id)) : accName(x.account_id) ?? '—'
  const dueOf = (x: Tx) => {
    if (x.card_id && x.invoice_month) { const c = data.cards.find((cc) => cc.id === x.card_id); return c ? invoiceDates(c, x.invoice_month).due : null }
    return x.status !== 'pago' ? x.date : null
  }
  const rootName = (x: Tx) => idx.root(x.category_id)?.name ?? ''
  const subName = (x: Tx) => { const c = idx.byId.get(x.category_id ?? ''); return c?.parent_id ? c.name : '' }

  const range = period.mode === 'mes' ? { from: period.month, to: monthEnd(period.month) } : period.mode === 'intervalo' ? { from: period.from, to: period.to } : null
  const list = useMemo(() => {
    const qq = norm(q)
    const lo = parseMoney(min), hi = parseMoney(max)
    const rows = data.transactions.filter((x) => {
      if (range && (x.date < range.from || x.date > range.to)) return false
      if (kind && kindOf(x, idx) !== kind) return false
      if (src && x.account_id !== src && x.card_id !== src && x.to_account_id !== src) return false
      if (cat && x.category_id !== cat && idx.root(x.category_id)?.id !== cat) return false
      if (method && x.payment_method !== method) return false
      if (status && x.status !== status) return false
      if (origin && (x.source ?? 'manual') !== origin) return false
      if (lo > 0 && x.amount < lo) return false
      if (hi > 0 && x.amount > hi) return false
      if (onlyReview && !x.needs_review) return false
      if (onlyDup && !dups.has(x.id)) return false
      if (qq && !norm(`${x.description} ${catLabel(x.category_id, idx)} ${x.notes ?? ''} ${x.amount.toFixed(2).replace('.', ',')} ${where(x)}`).includes(qq)) return false
      return true
    })
    const val = (x: Tx): string | number => {
      switch (sort.col) {
        case 'data': return x.date + (x.time ?? '')
        case 'hora': return x.time ?? ''
        case 'valor': return (txDir(x) === 'out' ? -1 : 1) * x.amount
        case 'descricao': return norm(x.description)
        case 'categoria': return norm(rootName(x))
        case 'subcategoria': return norm(subName(x))
        case 'conta': return norm(where(x))
        case 'tipo': return kindOf(x, idx)
        case 'forma': return x.payment_method ?? ''
        case 'situacao': return x.status
        case 'vencimento': return dueOf(x) ?? ''
        case 'origem': return x.source ?? ''
        case 'parcela': return x.installment_total ?? 0
        case 'obs': return norm(x.notes)
        case 'comprovante': return x.receipt_path ? 1 : 0
      }
    }
    return rows.sort((a, b) => { const A = val(a), B = val(b); return (A < B ? -1 : A > B ? 1 : 0) * sort.dir })
  }, [data.transactions, range?.from, range?.to, q, kind, src, cat, method, status, origin, min, max, onlyReview, onlyDup, dups, idx, sort]) // eslint-disable-line react-hooks/exhaustive-deps

  const income = sum(list.filter((x) => x.type === 'receita' && x.status === 'pago').map((x) => x.amount))
  const expense = sum(list.filter((x) => x.type === 'despesa' && x.status === 'pago').map((x) => x.amount))
  const pending = sum(list.filter((x) => x.type === 'despesa' && x.status !== 'pago').map((x) => x.amount))
  const shown = list.slice(0, limit)
  const groups = useMemo(() => {
    if (group === 'nenhum') return [{ key: '', label: '', items: shown }]
    const m = new Map<string, { label: string; items: Tx[] }>()
    for (const x of shown) {
      let key = x.date, label = `${cap(weekday(x.date))}, ${fmtDayMonth(x.date)}`
      if (group === 'semana') { const d = parts(x.date); const dow = new Date(d.y, d.m, d.d).getDay(); key = addDays(x.date, -dow); label = `Semana de ${fmtDayMonth(key)}` }
      if (group === 'mes') { key = monthStart(x.date); label = cap(fmtMonth(key)) }
      if (group === 'categoria') { key = idx.root(x.category_id)?.id ?? '_'; label = x.type === 'transferencia' ? 'Transferências' : x.type === 'pagamento_fatura' ? 'Pagamentos de fatura' : rootName(x) || 'Sem categoria' }
      const g = m.get(key) ?? { label, items: [] }
      g.items.push(x)
      m.set(key, g)
    }
    return [...m.entries()].map(([key, g]) => ({ key, ...g }))
  }, [shown, group, idx]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtersOn = [src, cat, method, status, origin, min, max].filter(Boolean).length + (onlyReview ? 1 : 0) + (onlyDup ? 1 : 0)
  const clearFilters = () => { setSrc(''); setCat(''); setMethod(''); setStatus(''); setOrigin(''); setMin(''); setMax(''); setOnlyReview(false); setOnlyDup(false); setKind(''); setQ('') }
  const toggleSort = (col: Col) => setSort((s) => (s.col === col ? { col, dir: (s.dir * -1) as 1 | -1 } : { col, dir: col === 'data' || col === 'valor' ? -1 : 1 }))
  const toggleSel = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allSel = shown.length > 0 && shown.every((x) => sel.has(x.id))

  // ----- ações -----
  const save = async (x: Tx, patch: Partial<Tx>) => {
    setEdit(null)
    try {
      await updateTx(x.id, patch)
      if (patch.category_id) offerRule(x, patch.category_id)
    } catch (e) { fail(e) }
  }
  const delMany = async (ids: string[]) => {
    if (!ids.length || (ids.length > 1 && !confirm(`Excluir ${ids.length} movimentações?`))) return
    try {
      const rows = await removeTx(ids)
      setSel(new Set())
      toast.success(ids.length > 1 ? `${ids.length} movimentações excluídas.` : 'Movimentação excluída.', { action: { label: 'Desfazer', onClick: () => restoreTx(rows).catch(fail) }, duration: 8000 })
    } catch (e) { fail(e) }
  }
  const bulkCategory = async (categoryId: string) => {
    const ids = [...sel].filter((id) => { const x = data.transactions.find((t) => t.id === id); return x && (x.type === 'despesa' || x.type === 'receita') })
    if (!ids.length || !categoryId) return
    try { await updateManyTx(ids, { category_id: categoryId, needs_review: false }); toast.success(`Categoria alterada em ${ids.length} movimentações.`); setSel(new Set()) } catch (e) { fail(e) }
  }
  const bulkPaid = async () => {
    const ids = [...sel].filter((id) => data.transactions.find((t) => t.id === id && t.status !== 'pago' && (t.type === 'despesa' || t.type === 'receita') && !t.card_id))
    if (!ids.length) return toast('Nenhuma das selecionadas está pendente.')
    try {
      const early = data.transactions.filter((x) => ids.includes(x.id) && x.date > t) // pagas antes do vencimento: valem hoje
      const rest = ids.filter((id) => !early.some((x) => x.id === id))
      if (rest.length) await updateManyTx(rest, { status: 'pago' })
      for (const x of early) await updateTx(x.id, paidPatch(x, data.cards, t))
      toast.success(`${ids.length} marcadas como pagas/recebidas.`); setSel(new Set())
    } catch (e) { fail(e) }
  }

  // ----- exportar -----
  const exportRows = (only?: Set<string>) => {
    const rows = (only?.size ? list.filter((x) => only.has(x.id)) : list)
    const head = ['Data', 'Horário', 'Descrição', 'Tipo', 'Categoria', 'Subcategoria', 'Banco ou carteira', 'Forma de pagamento', 'Valor', 'Parcela', 'Vencimento', 'Situação', 'Origem', 'Observações']
    const body: Cell[][] = rows.map((x) => [fmtDate(x.date), x.time?.slice(0, 5) ?? '', x.description, KIND_TEXT[kindOf(x, idx)], rootName(x), subName(x), where(x), x.payment_method ? PAY_LABEL[x.payment_method] : '',
      (txDir(x) === 'out' ? -1 : 1) * x.amount, x.installment_total ? `${x.installment_no}/${x.installment_total}` : '', dueOf(x) ? fmtDate(dueOf(x)!) : '', statusLabel(x), SOURCE_LABEL[x.source ?? 'manual'], x.notes ?? ''])
    return { head, body }
  }
  const periodText = range ? `${fmtDate(range.from)} a ${fmtDate(range.to)}` : 'Todo o período'
  const fname = `finora-extrato-${range ? range.from.slice(0, 7) : 'completo'}`

  // ----- células -----
  const CatSelect = ({ x }: { x: Tx }) => (
    <NSelect autoFocus defaultValue={x.category_id ?? ''} className="h-8 min-w-40 text-xs" onBlur={() => setEdit(null)} onChange={(e) => e.target.value && save(x, { category_id: e.target.value, needs_review: false })} aria-label="Categoria">
      <option value="">Escolha…</option>
      {data.categories.filter((c) => !c.parent_id && (x.type === 'receita' ? c.kind === 'receita' : c.kind !== 'receita')).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((r) => [
        <option key={r.id} value={r.id}>{r.name}</option>,
        ...data.categories.filter((c) => c.parent_id === r.id).map((c) => <option key={c.id} value={c.id}>{`${r.name} › ${c.name}`}</option>),
      ])}
    </NSelect>
  )
  const TextEdit = ({ x, value, onSave, type = 'text', className }: { x: Tx; value: string; onSave: (v: string) => void; type?: string; className?: string }) => (
    <Input autoFocus type={type} defaultValue={value} className={cn('h-8 text-sm', className)} onBlur={(e) => (e.target.value !== value ? onSave(e.target.value) : setEdit(null))}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEdit(null) }} aria-label={`Editar ${x.description}`} />
  )
  const editable = (x: Tx, col: Col) => !(x.type === 'pagamento_fatura' && col !== 'descricao' && col !== 'obs') && !(x.type === 'transferencia' && (col === 'categoria' || col === 'subcategoria' || col === 'situacao'))
  const cell = (x: Tx, col: Col): ReactNode => {
    const ed = edit?.id === x.id && edit.col === col
    switch (col) {
      case 'data': return ed ? <TextEdit x={x} type="date" value={x.date} onSave={(v) => { const c = x.card_id ? data.cards.find((cc) => cc.id === x.card_id) : null; save(x, { date: v, ...(c ? { invoice_month: invoiceMonthFor(c, v) } : {}) }) }} /> : <span className="whitespace-nowrap">{fmtDate(x.date).slice(0, 5)}</span>
      case 'hora': return ed ? <TextEdit x={x} type="time" value={x.time?.slice(0, 5) ?? ''} onSave={(v) => save(x, { time: v ? `${v}:00` : null })} /> : <span className="text-muted-foreground">{x.time?.slice(0, 5) ?? '—'}</span>
      case 'descricao': return ed ? <TextEdit x={x} value={x.description} onSave={(v) => v.trim() && save(x, { description: v.trim().slice(0, 140) })} /> : (
        <span className="flex items-center gap-1.5"><span className="truncate font-medium">{x.description}</span>
          {x.needs_review && <span className="shrink-0 rounded-full bg-warning/20 px-1.5 text-[10px] text-warning-ink">revisar</span>}
          {dups.has(x.id) && <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 text-[10px] text-negative">repetida?</span>}
        </span>)
      case 'tipo': return <span className="text-muted-foreground">{KIND_TEXT[kindOf(x, idx)]}</span>
      case 'categoria': case 'subcategoria':
        if (ed) return <CatSelect x={x} />
        return x.type === 'transferencia' || x.type === 'pagamento_fatura' ? <span className="text-muted-foreground">—</span>
          : <span className={cn(!x.category_id && 'text-warning-ink')}>{col === 'categoria' ? rootName(x) || 'Sem categoria' : subName(x) || '—'}</span>
      case 'conta': return <span className="truncate text-muted-foreground">{where(x)}</span>
      case 'forma': return <span className="text-muted-foreground">{x.payment_method ? PAY_LABEL[x.payment_method] : '—'}</span>
      case 'valor': return ed ? <TextEdit x={x} value={String(x.amount).replace('.', ',')} className="text-right" onSave={(v) => { const n = parseMoney(v); if (n > 0) save(x, { amount: Math.round(n * 100) / 100 }); else setEdit(null) }} />
        : <Flow value={x.amount} dir={txDir(x)} className={cn('font-semibold', x.status !== 'pago' && 'opacity-60')} />
      case 'parcela': return <span className="text-muted-foreground">{x.installment_total ? `${x.installment_no}/${x.installment_total}` : '—'}</span>
      case 'vencimento': { const d = dueOf(x); return <span className={cn('text-muted-foreground', d && d < t && x.status !== 'pago' && 'text-negative')}>{d ? fmtDate(d).slice(0, 5) : '—'}</span> }
      case 'situacao': return ed && !x.card_id ? (
        <NSelect autoFocus defaultValue={x.status} className="h-8 text-xs" onBlur={() => setEdit(null)} onChange={(e) => save(x, e.target.value === 'pago' ? paidPatch(x, data.cards, t) : { status: e.target.value as TxStatus })} aria-label="Situação">
          <option value="pago">{x.type === 'receita' ? 'Recebido' : 'Pago'}</option><option value="pendente">{x.type === 'receita' ? 'Para receber' : 'Para pagar'}</option><option value="previsto">Previsto</option>
        </NSelect>) : <span className={cn('rounded-full px-2 py-0.5 text-[11px]', x.status === 'pago' ? 'bg-muted text-muted-foreground' : x.date < t ? 'bg-destructive/10 text-negative' : 'bg-warning/20 text-warning-ink')}>{x.status !== 'pago' && x.date < t ? 'Atrasado' : statusLabel(x)}</span>
      case 'origem': return <span className="text-xs text-muted-foreground">{SOURCE_LABEL[x.source ?? 'manual']}{x.confirmed_by === 'extrato' ? ' ✓' : ''}</span>
      case 'obs': return ed ? <TextEdit x={x} value={x.notes ?? ''} onSave={(v) => save(x, { notes: v.trim().slice(0, 500) || null })} /> : <span className="truncate text-muted-foreground">{x.notes || '—'}</span>
      case 'comprovante': return x.receipt_path ? <Paperclip className="size-4 text-primary" aria-label="Tem comprovante" /> : <span className="text-muted-foreground">—</span>
    }
  }
  const inlineCols: Col[] = ['data', 'hora', 'descricao', 'categoria', 'subcategoria', 'valor', 'situacao', 'obs']
  const visible = COLS.filter((c) => cols.includes(c.id))

  return (
    <>
      <PageHeader title="Meu extrato" subtitle="Tudo o que entrou e saiu, como uma planilha que se organiza sozinha."
        actions={<>
          <Button variant="outline" onClick={() => setParams({ importar: '1' })}><Upload /> Importar</Button>
          <Button onClick={openQuick}><Plus /> Adicionar</Button>
        </>} />

      {/* período + busca */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border bg-card">
          <Button variant="ghost" size="icon" onClick={() => setPeriod({ mode: 'mes', month: addMonths(period.mode === 'mes' ? period.month : monthStart(t), -1) })} aria-label="Mês anterior"><ChevronLeft /></Button>
          <NSelect value={period.mode} onChange={(e) => { const v = e.target.value; setPeriod(v === 'tudo' ? { mode: 'tudo' } : v === 'intervalo' ? { mode: 'intervalo', from: range?.from ?? monthStart(t), to: range?.to ?? t } : { mode: 'mes', month: monthStart(t) }) }}
            className="h-9 border-0 bg-transparent px-1 text-sm font-medium shadow-none" aria-label="Período">
            <option value="mes">{period.mode === 'mes' ? cap(fmtMonth(period.month)) : 'Por mês'}</option>
            <option value="intervalo">Escolher datas…</option>
            <option value="tudo">Todo o período</option>
          </NSelect>
          <Button variant="ghost" size="icon" onClick={() => setPeriod({ mode: 'mes', month: addMonths(period.mode === 'mes' ? period.month : monthStart(t), 1) })} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
        {period.mode === 'intervalo' && (
          <div className="flex items-center gap-1 text-sm">
            <Input type="date" value={period.from} onChange={(e) => setPeriod({ ...period, from: e.target.value })} className="h-9 w-36" aria-label="De" /> até
            <Input type="date" value={period.to} onChange={(e) => setPeriod({ ...period, to: e.target.value })} className="h-9 w-36" aria-label="Até" />
          </div>
        )}
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar descrição, categoria, valor…" className="h-9 pl-8" aria-label="Pesquisar" />
        </div>
      </div>

      {/* tipo + ferramentas */}
      <div className="mb-3 grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="flex max-w-full overflow-x-auto rounded-lg border bg-card p-0.5 text-sm">
          {([['', 'Tudo'], ['entrada', 'Entradas'], ['saida', 'Saídas'], ['transferencia', 'Transferências'], ['estorno', 'Estornos']] as const).map(([v, l]) => (
            <button key={v} onClick={() => setKind(v)} className={cn('min-h-9 rounded-md px-2.5 py-1 whitespace-nowrap sm:min-h-0', kind === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>{l}</button>
          ))}
        </div>
        <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:contents [&>*]:shrink-0">
        <Popover>
          <PopoverTrigger render={<Button variant="outline" size="sm"><Filter /> Filtros{filtersOn ? ` (${filtersOn})` : ''}</Button>} />
          <PopoverContent className="grid max-h-[75dvh] w-[min(20rem,calc(100vw-2rem))] gap-2.5 overflow-y-auto">
            <NSelect value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Banco ou carteira"><option value="">Todos os bancos e carteiras</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}{data.cards.map((c) => <option key={c.id} value={c.id}>Cartão {c.name}</option>)}</NSelect>
            <NSelect value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria"><option value="">Todas as categorias</option>{data.categories.filter((c) => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NSelect>
            <NSelect value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Forma de pagamento"><option value="">Qualquer forma de pagamento</option>{(Object.keys(PAY_LABEL) as PayMethod[]).map((m) => <option key={m} value={m}>{PAY_LABEL[m]}</option>)}</NSelect>
            <NSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação"><option value="">Qualquer situação</option><option value="pago">Pagas / recebidas</option><option value="pendente">Para pagar / receber</option><option value="previsto">Previstas</option></NSelect>
            <NSelect value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="Origem"><option value="">Qualquer origem</option>{(Object.keys(SOURCE_LABEL) as TxSource[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</NSelect>
            <div className="flex items-center gap-2 text-sm"><Input value={min} onChange={(e) => setMin(e.target.value)} placeholder="Valor mín." inputMode="decimal" className="h-9" /> a <Input value={max} onChange={(e) => setMax(e.target.value)} placeholder="máx." inputMode="decimal" className="h-9" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Só as que precisam de revisão</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyDup} onChange={(e) => setOnlyDup(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Possíveis repetidas ({dups.size})</label>
            {filtersOn > 0 && <Button variant="ghost" size="sm" onClick={clearFilters}><X /> Limpar filtros</Button>}
          </PopoverContent>
        </Popover>
        <NSelect value={group} onChange={(e) => setGroup(e.target.value as Group)} className="h-8 w-auto text-sm" aria-label="Agrupar por">
          <option value="dia">Agrupar por dia</option><option value="semana">Por semana</option><option value="mes">Por mês</option><option value="categoria">Por categoria</option><option value="nenhum">Sem agrupar</option>
        </NSelect>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" size="sm" className="hidden md:inline-flex"><Columns3 /> Colunas</Button>} />
          <PopoverContent className="grid w-64 gap-1.5">
            <p className="text-xs text-muted-foreground">Escolha o que aparece na tabela.</p>
            {COLS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cols.includes(c.id)} disabled={c.id === 'descricao' || c.id === 'valor'}
                onChange={(e) => setCols((p) => (e.target.checked ? COLS.map((x) => x.id).filter((id) => p.includes(id) || id === c.id) : p.filter((x) => x !== c.id)))} className="size-4 accent-[var(--primary)]" />{c.label}</label>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setCols(COLS.filter((c) => c.essential).map((c) => c.id))}>Voltar ao padrão</Button>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" size="sm"><Download /> Exportar</Button>} />
          <PopoverContent className="grid w-56 gap-1">
            <p className="mb-1 text-xs text-muted-foreground">{sel.size ? `${sel.size} selecionadas` : `${list.length} movimentações do filtro`}</p>
            <Button variant="ghost" size="sm" className="justify-start" onClick={() => { const r = exportRows(sel); toXLSX(r.head, r.body, fname) }}><FileSpreadsheet /> Excel</Button>
            <Button variant="ghost" size="sm" className="justify-start" onClick={() => { const r = exportRows(sel); toCSV(r.head, r.body, fname) }}><FileText /> CSV</Button>
            <Button variant="ghost" size="sm" className="justify-start" onClick={() => { const r = exportRows(sel); if (!toPDF('Meu extrato · FINORA', periodText, r.head, r.body, [8])) toast.error('Permita janelas pop-up para gerar o PDF.') }}><FileText /> PDF</Button>
          </PopoverContent>
        </Popover>
        <Button variant={selecting ? 'secondary' : 'ghost'} size="sm" onClick={() => { setSelecting(!selecting); setSel(new Set()) }}><CheckSquare /> Selecionar</Button>
        <Button variant="ghost" size="sm" onClick={() => setTrashOpen(true)} title="Desfazer exclusões"><RotateCcw /> Excluídas</Button>
        </div>
      </div>

      {/* resumo do filtro */}
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-muted/50 px-4 py-2.5 text-sm">
        <span className="text-muted-foreground">{list.length} {list.length === 1 ? 'movimentação' : 'movimentações'}</span>
        <span>Entrou <Flow value={income} dir="in" className="font-semibold" /></span>
        <span>Saiu <Flow value={expense} dir="out" className="font-semibold" /></span>
        <span>Resultado <Money value={income - expense} tone="auto" className="font-semibold" /></span>
        {pending > 0 && <span className="text-muted-foreground">Ainda para pagar <Money value={pending} /></span>}
      </div>

      {/* ações em massa */}
      {sel.size > 0 && (
        <div className="sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-accent px-3 py-2 text-sm shadow-sm">
          <b>{sel.size} selecionadas</b>
          <NSelect defaultValue="" onChange={(e) => { bulkCategory(e.target.value); e.target.value = '' }} className="h-8 w-auto text-sm" aria-label="Mudar categoria das selecionadas">
            <option value="">Mudar categoria…</option>
            {data.categories.filter((c) => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((r) => [
              <option key={r.id} value={r.id}>{r.name}</option>,
              ...data.categories.filter((c) => c.parent_id === r.id).map((c) => <option key={c.id} value={c.id}>{`${r.name} › ${c.name}`}</option>),
            ])}
          </NSelect>
          <Button size="sm" variant="outline" onClick={bulkPaid}><Check /> Marcar como pagas</Button>
          <Button size="sm" variant="outline" className="text-negative" onClick={() => delMany([...sel])}><Trash2 /> Excluir</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Cancelar</Button>
        </div>
      )}

      {!list.length ? (
        <EmptyState icon={Receipt} title="Nada por aqui" text={data.transactions.length ? 'Nenhuma movimentação com esses filtros.' : 'Adicione seu primeiro gasto ou importe um extrato do banco.'}
          action={data.transactions.length ? (filtersOn || q || kind ? <Button variant="outline" onClick={clearFilters}>Limpar filtros</Button> : undefined) : <Button onClick={openQuick}><Plus /> Adicionar</Button>} />
      ) : (
        <>
          {/* computador: tabela */}
          <div className="hidden rounded-2xl border bg-card max-xl:overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="sticky top-14 z-[5] bg-card/95 backdrop-blur">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  {selecting && <th className="w-9 px-3 py-2.5"><button onClick={() => setSel(allSel ? new Set() : new Set(shown.map((x) => x.id)))} aria-label="Selecionar todas">{allSel ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}</button></th>}
                  {visible.map((c) => (
                    <th key={c.id} className={cn('px-3 py-2.5 font-medium', c.id === 'valor' && 'text-right')}>
                      <button onClick={() => toggleSort(c.id)} className={cn('inline-flex items-center gap-1 hover:text-foreground', sort.col === c.id && 'text-foreground')}>
                        {c.label}{sort.col === c.id ? (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-30" />}
                      </button>
                    </th>
                  ))}
                  <th className="w-24 px-3 py-2.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => [
                  g.label && (
                    <tr key={`g-${g.key}`} className="bg-muted/40 text-xs text-muted-foreground">
                      <td colSpan={visible.length + (selecting ? 2 : 1)} className="px-3 py-1.5">
                        <span className="font-medium text-foreground">{g.label}</span>
                        <span className="float-right">{(() => { const i = sum(g.items.filter((x) => x.type === 'receita').map((x) => x.amount)), o = sum(g.items.filter((x) => x.type === 'despesa').map((x) => x.amount)); return <>{i > 0 && <Flow value={i} dir="in" className="mr-3" />}{o > 0 && <Flow value={o} dir="out" />}</> })()}</span>
                      </td>
                    </tr>
                  ),
                  ...g.items.map((x) => (
                    <tr key={x.id} className={cn('group border-b last:border-0 hover:bg-muted/30', sel.has(x.id) && 'bg-accent/40')}>
                      {selecting && <td className="px-3 py-2"><button onClick={() => toggleSel(x.id)} aria-label={`Selecionar ${x.description}`}>{sel.has(x.id) ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}</button></td>}
                      {visible.map((c) => (
                        <td key={c.id} className={cn('max-w-64 px-3 py-2', c.id === 'valor' && 'text-right', inlineCols.includes(c.id) && editable(x, c.id) && 'cursor-text')}
                          onClick={() => inlineCols.includes(c.id) && editable(x, c.id) && !(edit?.id === x.id && edit.col === c.id) && setEdit({ id: x.id, col: c.id })}
                          title={inlineCols.includes(c.id) && editable(x, c.id) ? 'Clique para editar' : undefined}>
                          {cell(x, c.id)}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon-sm" onClick={() => setDetails(x.id)} aria-label="Ver detalhes" title="Ver detalhes"><FileText /></Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => delMany([x.id])} aria-label="Excluir" title="Excluir" className="opacity-0 group-hover:opacity-100 focus:opacity-100"><Trash2 /></Button>
                      </td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>

          {/* celular: lista fácil de ler */}
          <div className="overflow-hidden rounded-2xl border bg-card md:hidden">
            {groups.map((g) => (
              <div key={g.key || 'all'}>
                {g.label && <div className="border-b bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</div>}
                <ul className="divide-y">
                  {g.items.map((x) => (
                    <li key={x.id} className={cn('flex items-center gap-3 px-4 py-3', sel.has(x.id) && 'bg-accent/40')}>
                      {selecting && <button onClick={() => toggleSel(x.id)} aria-label={`Selecionar ${x.description}`}>{sel.has(x.id) ? <CheckSquare className="size-5 text-primary" /> : <Square className="size-5 text-muted-foreground" />}</button>}
                      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => (selecting ? toggleSel(x.id) : setDetails(x.id))}>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5"><span className="truncate text-[15px] font-medium">{x.description}</span>{x.needs_review && <span className="shrink-0 rounded-full bg-warning/20 px-1.5 text-[10px] text-warning-ink">revisar</span>}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {x.type === 'transferencia' || x.type === 'pagamento_fatura' ? where(x) : `${catLabel(x.category_id, idx)} · ${where(x)}`}{x.time ? ` · ${x.time.slice(0, 5)}` : ''}
                          </span>
                        </span>
                        <span className="text-right">
                          <Flow value={x.amount} dir={txDir(x)} className="block text-[15px] font-semibold" />
                          {x.status !== 'pago' && <span className={cn('text-[11px]', x.date < t ? 'text-negative' : 'text-warning-ink')}>{x.date < t ? 'atrasado' : statusLabel(x).toLowerCase()}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {list.length > limit && <div className="mt-3 text-center"><Button variant="outline" onClick={() => setLimit(limit + 200)}>Mostrar mais ({list.length - limit})</Button></div>}
        </>
      )}

      <TxDetails txId={details} onClose={() => setDetails(null)} />
      <TrashDialog open={trashOpen} onClose={() => setTrashOpen(false)} mode={mode} trash={trash} present={new Set(data.transactions.map((x) => x.id))} onRestore={(rows) => restoreTx(rows).then(() => toast.success(rows.length > 1 ? `${rows.length} movimentações voltaram.` : 'A movimentação voltou.')).catch(fail)} />
      <ImportDialog open={importOpen} onClose={() => setParams({})} />
    </>
  )
}

/** "Excluídas": desfazer exclusões (desta sessão e, com a conta, dos últimos 30 dias). */
function TrashDialog({ open, onClose, mode, trash, present, onRestore }: { open: boolean; onClose: () => void; mode: 'real' | 'demo' | null; trash: Tx[]; present: Set<string>; onRestore: (rows: Tx[]) => void }) {
  const [remote, setRemote] = useState<Tx[] | null>(null)
  useEffect(() => {
    if (!open || mode !== 'real') return
    const since = new Date(Date.now() - 30 * 86400e3).toISOString()
    supabase.from('transaction_history').select('tx_id, old_row, at').eq('action', 'excluiu').gte('at', since).order('at', { ascending: false }).limit(200)
      .then(({ data }) => setRemote((data ?? []).map((r) => r.old_row as Tx)))
  }, [open, mode])
  const all = new Map<string, Tx>()
  for (const x of [...trash, ...(remote ?? [])]) if (x?.id && !present.has(x.id) && !all.has(x.id)) all.set(x.id, x)
  const rows = [...all.values()]
  const clean = (x: Tx): Tx => { const { user_id: _u, updated_at: _a, ...r } = x as Tx & { user_id?: string; updated_at?: string }; void _u; void _a; return r as Tx }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Movimentações excluídas</DialogTitle><DialogDescription>Toque em “Restaurar” para trazer de volta. {mode === 'real' ? 'Ficam aqui por 30 dias.' : 'Na demonstração, só as excluídas agora.'}</DialogDescription></DialogHeader>
        {!rows.length ? <p className="text-sm text-muted-foreground">{mode === 'real' && !remote ? 'Carregando…' : 'Nada excluído recentemente.'}</p> : (
          <ul className="divide-y">
            {rows.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{x.description}</p><p className="text-xs text-muted-foreground">{fmtDate(x.date)}</p></div>
                <Flow value={x.amount} dir={txDir(x)} className="font-medium" />
                <Button size="sm" variant="outline" onClick={() => onRestore([clean(x)])}><RotateCcw /> Restaurar</Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
