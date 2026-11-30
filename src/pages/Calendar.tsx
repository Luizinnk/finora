import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useData } from '@/lib/store'
import { cardInvoices } from '@/lib/finance'
import { isPlanned } from '@/lib/planned'
import { addMonths, cap, daysIn, fmtMonth, monthEnd, monthStart, parts, today, ymd, fmtDate, WEEKDAYS } from '@/lib/format'
import { Money, PageHeader, Panel } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { useActions } from '@/components/actions'
import { cn } from '@/lib/utils'
import type { Tx } from '@/lib/types'
import type { Invoice } from '@/lib/finance'

interface Ev { date: string; label: string; amount: number; kind: 'pagar' | 'receber' | 'fatura' | 'pago' | 'meta'; tx?: Tx; inv?: Invoice; sub?: string }
const DOT: Record<Ev['kind'], string> = { pagar: 'bg-negative', receber: 'bg-positive', fatura: 'bg-[var(--chart-1)]', pago: 'bg-muted-foreground/40', meta: 'bg-[var(--chart-7)]' }

export function Calendar() {
  const { data } = useData()
  const { markPaid, payInvoice } = useActions()
  const [month, setMonth] = useState(monthStart(today()))
  const [sel, setSel] = useState(today())
  const events = useMemo(() => {
    const from = monthStart(month), to = monthEnd(month)
    const out: Ev[] = []
    for (const x of data.transactions) {
      if (x.date < from || x.date > to || (x.card_id && !(x.status === 'previsto' && isPlanned(x))) || (x.type !== 'receita' && x.type !== 'despesa')) continue
      const sub = x.installment_total ? `parcela ${x.installment_no}/${x.installment_total}` : x.recurrence !== 'nenhuma' ? 'recorrente' : undefined
      out.push({ date: x.date, label: x.description, amount: x.amount, kind: x.status === 'pago' ? 'pago' : x.type === 'receita' ? 'receber' : 'pagar', tx: x, sub })
    }
    for (const c of data.cards) for (const inv of cardInvoices(c, data.transactions)) if (inv.due >= from && inv.due <= to && inv.total > 0) out.push({ date: inv.due, label: `Fatura ${c.name}`, amount: inv.remaining || inv.total, kind: inv.remaining > 0 ? 'fatura' : 'pago', inv, sub: inv.remaining > 0 ? `vencimento · ${inv.items.length} compras` : 'paga' })
    for (const g of data.goals) if (g.deadline && g.deadline >= from && g.deadline <= to) out.push({ date: g.deadline, label: `Prazo da meta: ${g.name}`, amount: g.target, kind: 'meta' })
    return out
  }, [data, month])
  const { y, m } = parts(month)
  const firstDow = new Date(y, m, 1).getDay()
  const cells = [...Array(firstDow).fill(null), ...Array.from({ length: daysIn(y, m) }, (_, i) => ymd(y, m, i + 1))]
  const dayEvents = events.filter((e) => e.date === sel)

  return (
    <>
      <PageHeader title="Calendário financeiro" subtitle="Contas, recebimentos, faturas, parcelas e prazos de metas." actions={
        <div className="flex items-center rounded-lg border">
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{cap(fmtMonth(month))}</span>
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>} />
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">{WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} />
              const evs = events.filter((e) => e.date === d)
              const out = evs.filter((e) => e.kind === 'pagar' || e.kind === 'fatura').reduce((a, e) => a + e.amount, 0)
              return (
                <button key={d} onClick={() => setSel(d)} className={cn('flex min-h-16 flex-col items-start gap-1 rounded-lg border p-1.5 text-left text-xs transition hover:bg-muted', d === sel && 'border-primary bg-accent/50', d === today() && 'font-semibold')}>
                  <span className={cn(d === today() && 'rounded-full bg-primary px-1.5 text-primary-foreground')}>{parts(d).d}</span>
                  <span className="flex flex-wrap gap-0.5">{evs.slice(0, 5).map((e, k) => <i key={k} className={cn('size-1.5 rounded-full', DOT[e.kind])} />)}</span>
                  {out > 0 && <Money value={-out} className="hidden text-[10px] text-muted-foreground sm:block" />}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
            {([['pagar', 'A pagar'], ['receber', 'A receber'], ['fatura', 'Fatura'], ['meta', 'Meta'], ['pago', 'Já pago']] as const).map(([k, l]) => <span key={k} className="flex items-center gap-1"><i className={cn('size-2 rounded-full', DOT[k])} />{l}</span>)}
          </div>
        </Panel>
        <Panel title={fmtDate(sel)}>
          {!dayEvents.length ? <p className="text-sm text-muted-foreground">Nada marcado para este dia.</p> : (
            <ul className="divide-y">
              {dayEvents.map((e, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <i className={cn('size-2 shrink-0 rounded-full', DOT[e.kind])} />
                  <div className="min-w-0 flex-1"><p className="truncate">{e.label}</p>{e.sub && <p className="text-xs text-muted-foreground">{e.sub}</p>}</div>
                  <Money value={e.kind === 'receber' ? e.amount : e.kind === 'meta' ? e.amount : -e.amount} tone={e.kind === 'receber' ? 'pos' : undefined} className={cn('font-medium', e.kind === 'pago' && 'text-muted-foreground')} />
                  {e.tx && e.kind !== 'pago' && <Button size="xs" variant="outline" onClick={() => markPaid(e.tx!)}>{e.kind === 'receber' ? 'Recebi' : 'Paguei'}</Button>}
                  {e.inv && e.kind === 'fatura' && <Button size="xs" variant="outline" onClick={() => payInvoice(e.inv!)}>Pagar</Button>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
