import { useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, Repeat } from 'lucide-react'
import { toast } from 'sonner'
import { fail, useData } from '@/lib/store'
import { cardInvoices, detectRecurring } from '@/lib/finance'
import { isPlanned } from '@/lib/planned'
import { addDays, addMonths, cap, daysIn, fmtDate, fmtDayMonth, fmtMonth, monthEnd, monthStart, parts, relDay, sum, today, weekday, ymd, WEEKDAYS } from '@/lib/format'
import { EmptyState, Flow, Money, PageHeader, Panel } from '@/components/bits'
import { Link } from 'react-router-dom'
import { debtDues } from '@/lib/debts'
import { Button, buttonVariants } from '@/components/ui/button'
import { useActions } from '@/components/actions'
import { useTxDialog } from '@/components/TxDialog'
import { cardLabel } from '@/lib/txlabels'
import { cn } from '@/lib/utils'
import type { Tx } from '@/lib/types'
import type { Invoice } from '@/lib/finance'

interface Ev { date: string; label: string; amount: number; kind: 'pagar' | 'receber' | 'fatura' | 'pago' | 'recebido' | 'meta'; tx?: Tx; inv?: Invoice; debt?: boolean; sub?: string; late?: boolean }
const DOT: Record<Ev['kind'], string> = { pagar: 'bg-negative', receber: 'bg-positive', fatura: 'bg-[var(--chart-1)]', pago: 'bg-muted-foreground/40', recebido: 'bg-positive/40', meta: 'bg-[var(--chart-7)]' }
type Tab = 'pagar' | 'receber' | 'atrasado' | 'paguei' | 'recebi'

export function Calendar() {
  const { data, addTx } = useData()
  const { markPaid, payInvoice } = useActions()
  const { openTx } = useTxDialog()
  const t = today()
  const [tab, setTab] = useState<Tab>('pagar')
  const [view, setView] = useState<'lista' | 'calendario'>('lista')
  const [month, setMonth] = useState(monthStart(t))
  const [sel, setSel] = useState(t)

  const sub = (x: Tx) => x.installment_total ? `parcela ${x.installment_no}/${x.installment_total}` : x.recurrence !== 'nenhuma' ? 'todo mês' : x.status === 'previsto' ? 'previsto' : undefined
  const lists = useMemo(() => {
    const ahead = addDays(t, 60), back = addDays(t, -90), ms = monthStart(t), me = monthEnd(t)
    const invoices = data.cards.filter((c) => !c.archived).flatMap((c) => cardInvoices(c, data.transactions, t).map((inv) => ({ c, inv })))
    const invEv = (c: (typeof invoices)[number]['c'], inv: Invoice): Ev => ({ date: inv.due, label: `Fatura ${cardLabel(c.name)}`, amount: inv.remaining, kind: 'fatura', inv, sub: `${inv.items.length} compras`, late: inv.due < t })
    const open = data.transactions.filter((x) => x.status !== 'pago' && (x.type === 'despesa' || x.type === 'receita') && (!x.card_id || (x.status === 'previsto' && isPlanned(x))))
    const ev = (x: Tx, late = false): Ev => ({ date: x.date, label: x.description, amount: x.amount, kind: x.type === 'receita' ? 'receber' : 'pagar', tx: x, sub: sub(x), late })
    const debts = debtDues(data, ahead, t).map((d): Ev => ({ date: d.date, label: `Parcela ${d.debt.name}`, amount: d.amount, kind: 'pagar', debt: true, sub: 'dívida', late: d.date < t }))
    return {
      pagar: [...debts.filter((e) => !e.late), ...open.filter((x) => x.type === 'despesa' && x.date >= t && x.date <= ahead).map((x) => ev(x)), ...invoices.filter(({ inv }) => inv.remaining > 0 && inv.due >= t && inv.due <= ahead).map(({ c, inv }) => invEv(c, inv))].sort((a, b) => a.date.localeCompare(b.date)),
      receber: open.filter((x) => x.type === 'receita' && x.date >= t && x.date <= ahead).map((x) => ev(x)).sort((a, b) => a.date.localeCompare(b.date)),
      atrasado: [...debts.filter((e) => e.late), ...open.filter((x) => x.date < t && x.date >= back && !(x.status === 'previsto' && isPlanned(x) && x.type === 'despesa' && x.card_id)).map((x) => ev(x, true)), ...invoices.filter(({ inv }) => inv.remaining > 0 && inv.due < t).map(({ c, inv }) => invEv(c, inv))].sort((a, b) => a.date.localeCompare(b.date)),
      paguei: data.transactions.filter((x) => x.status === 'pago' && ((x.type === 'despesa' && !x.card_id) || x.type === 'pagamento_fatura') && x.date >= ms && x.date <= me)
        .map((x): Ev => ({ date: x.date, label: x.description, amount: x.amount, kind: 'pago', tx: x, sub: sub(x) })).sort((a, b) => b.date.localeCompare(a.date)),
      recebi: data.transactions.filter((x) => x.status === 'pago' && x.type === 'receita' && !x.card_id && x.date >= ms && x.date <= me)
        .map((x): Ev => ({ date: x.date, label: x.description, amount: x.amount, kind: 'recebido', tx: x })).sort((a, b) => b.date.localeCompare(a.date)),
    }
  }, [data, t])

  const suggestions = useMemo(() => detectRecurring(data, t).filter((r) => r.last.recurrence === 'nenhuma' && !r.last.recurrence_group && !r.last.installment_group && !r.last.debt_id && r.months >= 2).slice(0, 4), [data, t])
  const makeFixed = async (r: (typeof suggestions)[number]) => {
    try {
      await addTx({ type: 'despesa', description: r.name, amount: r.amount, date: r.next > t ? r.next : addMonths(r.last.date, 1), category_id: r.categoryId, account_id: r.last.account_id, card_id: r.last.card_id, payment_method: r.last.payment_method ?? 'pix', status: 'previsto', installments: 1, recurrence: 'mensal', source: 'recorrencia' })
      toast.success(`${r.name} agora é uma conta fixa: as próximas aparecem aqui sozinhas.`)
    } catch (e) { fail(e) }
  }

  // calendário
  const events = useMemo(() => {
    const from = monthStart(month), to = monthEnd(month)
    const out: Ev[] = []
    for (const x of data.transactions) {
      if (x.date < from || x.date > to || (x.card_id && !(x.status === 'previsto' && isPlanned(x))) || (x.type !== 'receita' && x.type !== 'despesa')) continue
      out.push({ date: x.date, label: x.description, amount: x.amount, kind: x.status === 'pago' ? (x.type === 'receita' ? 'recebido' : 'pago') : x.type === 'receita' ? 'receber' : 'pagar', tx: x, sub: sub(x) })
    }
    for (const c of data.cards) for (const inv of cardInvoices(c, data.transactions, t)) if (inv.due >= from && inv.due <= to && inv.total > 0) out.push({ date: inv.due, label: `Fatura ${cardLabel(c.name)}`, amount: inv.remaining || inv.total, kind: inv.remaining > 0 ? 'fatura' : 'pago', inv, sub: inv.remaining > 0 ? `${inv.items.length} compras` : 'paga' })
    for (const d of debtDues(data, to, t)) if (d.date >= from) out.push({ date: d.date, label: `Parcela ${d.debt.name}`, amount: d.amount, kind: 'pagar', debt: true, sub: 'dívida' })
    for (const g of data.goals) if (g.deadline && g.deadline >= from && g.deadline <= to) out.push({ date: g.deadline, label: `Prazo da meta: ${g.name}`, amount: g.target, kind: 'meta' })
    return out
  }, [data, month, t])
  const { y, m } = parts(month)
  const cells = [...Array(new Date(y, m, 1).getDay()).fill(null), ...Array.from({ length: daysIn(y, m) }, (_, i) => ymd(y, m, i + 1))]
  const dayEvents = events.filter((e) => e.date === sel)

  const TABS: { id: Tab; label: string; tone?: string }[] = [
    { id: 'pagar', label: 'Preciso pagar' }, { id: 'receber', label: 'Tenho para receber' }, { id: 'atrasado', label: 'Está atrasado', tone: 'text-negative' },
    { id: 'paguei', label: 'Já paguei' }, { id: 'recebi', label: 'Já recebi' },
  ]
  const cur = lists[tab]
  const EMPTY: Record<Tab, string> = { pagar: 'Nada para pagar nos próximos 60 dias.', receber: 'Nenhum dinheiro previsto para entrar. Cadastre seu salário ou outros recebimentos.', atrasado: 'Nada atrasado. 🎉', paguei: 'Nenhum pagamento neste mês ainda.', recebi: 'Nada recebido neste mês ainda.' }

  const Row = ({ e }: { e: Ev }) => (
    <li className="flex items-center gap-3 py-3">
      <div className="w-12 shrink-0 text-center"><p className="text-xs text-muted-foreground">{weekday(e.date)}</p><p className="font-medium">{fmtDayMonth(e.date)}</p></div>
      <button className="min-w-0 flex-1 text-left" onClick={() => e.tx && openTx({ id: e.tx.id })} disabled={!e.tx}>
        <p className="truncate text-[15px]">{e.label}</p>
        <p className={cn('text-xs', e.late ? 'text-negative' : 'text-muted-foreground')}>{e.late ? `venceu ${relDay(e.date)}` : relDay(e.date)}{e.sub ? ` · ${e.sub}` : ''}</p>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
        <Flow value={e.amount} dir={e.kind === 'receber' || e.kind === 'recebido' ? 'in' : 'out'} className={cn('font-semibold', (e.kind === 'pago' || e.kind === 'recebido') && 'opacity-70')} />
        {e.tx && (e.kind === 'pagar' || e.kind === 'receber') && <Button size="sm" variant="outline" onClick={() => markPaid(e.tx!)}>{e.kind === 'receber' ? 'Recebi' : 'Paguei'}</Button>}
        {e.inv && e.kind === 'fatura' && <Button size="sm" variant="outline" onClick={() => payInvoice(e.inv!)}>Pagar</Button>}
        {e.debt && <Link to="/dividas" className={buttonVariants({ size: 'sm', variant: 'outline' })}>Pagar</Link>}
      </div>
    </li>
  )

  return (
    <>
      <PageHeader title="Contas a pagar e receber" subtitle="O que vence, o que vai entrar e o que já foi resolvido."
        actions={<>
          <Button variant="outline" onClick={() => openTx({ type: 'receita', status: 'pendente' })}><Plus /> A receber</Button>
          <Button onClick={() => openTx({ type: 'despesa', status: 'pendente' })}><Plus /> Conta a pagar</Button>
        </>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="-mx-4 flex max-w-[100vw] gap-1 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:rounded-xl sm:border sm:bg-card sm:p-1">
          {TABS.map((x) => (
            <button key={x.id} onClick={() => { setTab(x.id); setView('lista') }} className={cn('min-h-10 shrink-0 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap sm:min-h-0', tab === x.id && view === 'lista' ? 'bg-primary text-primary-foreground' : cn('hover:bg-muted', x.tone ?? 'text-muted-foreground'))}>
              {x.label}{lists[x.id].length ? ` (${lists[x.id].length})` : ''}
            </button>
          ))}
        </div>
        <Button variant={view === 'calendario' ? 'secondary' : 'outline'} size="sm" onClick={() => setView(view === 'lista' ? 'calendario' : 'lista')}>{view === 'lista' ? <><CalendarDays /> Ver calendário</> : <><List /> Ver lista</>}</Button>
      </div>

      {view === 'lista' ? (
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Panel title={TABS.find((x) => x.id === tab)!.label} action={cur.length ? <Money value={sum(cur.map((e) => e.amount))} className="text-sm font-semibold" /> : undefined}>
            {!cur.length ? <EmptyState icon={CalendarDays} title="Tudo em ordem" text={EMPTY[tab]} /> : <ul className="divide-y">{cur.map((e, i) => <Row key={i} e={e} />)}</ul>}
          </Panel>
          <div className="grid content-start gap-4">
            <Panel title={<span className="flex items-center gap-1.5"><Repeat className="size-4" /> Contas que se repetem</span>}>
              {!suggestions.length ? <p className="text-sm text-muted-foreground">Quando eu perceber uma conta que se repete todo mês (luz, internet, academia…), sugiro aqui para você não precisar lançar de novo.</p> : (
                <ul className="grid gap-2">
                  {suggestions.map((r) => (
                    <li key={r.key} className="rounded-xl border p-3 text-sm">
                      <p><b>{r.name}</b> aparece há {r.months} meses (<Money value={r.amount} />).</p>
                      <Button size="sm" variant="outline" className="mt-2" onClick={() => makeFixed(r)}><Repeat /> Transformar em conta fixa</Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <p className="px-1 text-xs text-muted-foreground">Você recebe um lembrete antes de cada vencimento (no sino e, com os lembretes ativados, no celular). Quando um pagamento do extrato bater com uma conta daqui, eu pergunto em “Precisa da sua atenção” se é a mesma.</p>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Panel title={<div className="flex items-center gap-1"><Button variant="ghost" size="icon-sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button><span className="min-w-32 text-center">{cap(fmtMonth(month))}</span><Button variant="ghost" size="icon-sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button></div>}>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">{WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((d, i) => {
                if (!d) return <span key={`e${i}`} />
                const evs = events.filter((e) => e.date === d)
                const out = evs.filter((e) => e.kind === 'pagar' || e.kind === 'fatura').reduce((a, e) => a + e.amount, 0)
                return (
                  <button key={d} onClick={() => setSel(d)} className={cn('flex min-h-16 flex-col items-start gap-1 rounded-lg border p-1.5 text-left text-xs transition hover:bg-muted', d === sel && 'border-primary bg-accent/50', d === t && 'font-semibold')}>
                    <span className={cn(d === t && 'rounded-full bg-primary px-1.5 text-primary-foreground')}>{parts(d).d}</span>
                    <span className="flex flex-wrap gap-0.5">{evs.slice(0, 5).map((e, k) => <i key={k} className={cn('size-1.5 rounded-full', DOT[e.kind])} />)}</span>
                    {out > 0 && <Money value={-out} className="hidden text-[10px] text-muted-foreground sm:block" />}
                  </button>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {([['pagar', 'Para pagar'], ['receber', 'Para receber'], ['fatura', 'Fatura'], ['meta', 'Meta'], ['pago', 'Já pago']] as const).map(([k, l]) => <span key={k} className="flex items-center gap-1"><i className={cn('size-2 rounded-full', DOT[k])} />{l}</span>)}
            </div>
          </Panel>
          <Panel title={fmtDate(sel)}>
            {!dayEvents.length ? <p className="text-sm text-muted-foreground">Nada marcado para este dia.</p> : <ul className="divide-y">{dayEvents.map((e, i) => <Row key={i} e={e} />)}</ul>}
          </Panel>
        </div>
      )}
    </>
  )
}
