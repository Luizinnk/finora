import { useMemo, useState } from 'react'
import { CalendarClock, Check, Gift, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { fail, useData } from '@/lib/store'
import { catIndex, catLabel, invoiceMonthFor } from '@/lib/finance'
import { suggestCategory } from '@/lib/categorize'
import { occasions, plannedList, type PlannedItem } from '@/lib/planned'
import { MONTHS_SHORT, fmtDate, fmtMonth, norm, parseMoney, parts, plural, relDay, today } from '@/lib/format'
import type { Category } from '@/lib/types'
import { EmptyState, Field, Money, NSelect, PageHeader, Panel, inputMoney } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTxDialog } from '@/components/TxDialog'
import { cn } from '@/lib/utils'

const byPath = (cats: Category[], path: string) => {
  const [p, s] = path.split(' › ')
  const root = cats.find((c) => !c.parent_id && norm(c.name) === norm(p))
  if (!root) return null
  return (s && cats.find((c) => c.parent_id === root.id && norm(c.name) === norm(s))) || root
}

export function Planned() {
  const { data, addTx, updateTx, removeTx } = useData()
  const { openTx } = useTxDialog()
  const t = today()
  const p = useMemo(() => plannedList(data, t), [data, t])
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const occ = useMemo(() => occasions(t), [t])
  const accounts = data.accounts.filter((a) => !a.archived && a.kind !== 'investimento')
  const cards = data.cards.filter((c) => !c.archived)

  const [desc, setDesc] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [occKey, setOccKey] = useState<string | null>(null)
  const [cat, setCat] = useState('')
  const [source, setSource] = useState(accounts[0] ? `a:${accounts[0].id}` : '')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const expenseCats = data.categories.filter((c) => {
    const root = c.parent_id ? data.categories.find((r) => r.id === c.parent_id) : c
    return root && root.kind !== 'receita'
  }).sort((a, b) => catLabel(a.id, idx).localeCompare(catLabel(b.id, idx)))
  const occasion = occ.find((o) => o.key === occKey)
  const autoCat = (occasion && byPath(data.categories, occasion.cat)?.id) || (desc.trim() ? suggestCategory(desc, 'despesa', data) : null)

  const pickOccasion = (key: string) => {
    const o = occ.find((x) => x.key === key)!
    setOccKey(key); setDate(o.date)
    if (!desc.trim()) setDesc(o.key === 'natal' ? 'Presente de Natal' : `Presente · ${o.label}`)
  }

  const save = async () => {
    const value = parseMoney(amount)
    if (!desc.trim()) return toast.error('Diga o que é. Ex.: Presente do Henrique.')
    if (!(value > 0)) return toast.error('Informe o valor.')
    if (!date) return toast.error('Escolha a data (ou toque em Natal, Dia das Crianças…).')
    if (date < t) return toast.error('Escolha uma data de hoje em diante.')
    const [kind, id] = source.split(':')
    setBusy(true)
    try {
      await addTx({
        type: 'despesa', description: desc.trim().slice(0, 140), amount: value, date, category_id: cat || autoCat,
        account_id: kind === 'a' ? id : null, card_id: kind === 'c' ? id : null, payment_method: kind === 'c' ? 'credito' : 'pix',
        status: 'previsto', installments: 1, recurrence: 'nenhuma', notes: notes.trim() ? notes.trim().slice(0, 500) : null,
      })
      toast.success(`Programado: ${desc.trim()} em ${fmtDate(date)}. Eu lembro você antes.`)
      setDesc(''); setAmount(''); setDate(''); setOccKey(null); setCat(''); setNotes('')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  /** Comprou/pagou: vira gasto de verdade (com a data de hoje, se foi antes do previsto). */
  const paid = async (i: PlannedItem) => {
    const x = i.tx
    const when = x.date > t ? t : x.date
    const card = x.card_id ? data.cards.find((c) => c.id === x.card_id) : null
    try {
      await updateTx(x.id, { status: 'pago', date: when, ...(card ? { invoice_month: invoiceMonthFor(card, when) } : {}) })
      toast.success(`Pago: ${x.description}.`, { action: { label: 'Desfazer', onClick: () => updateTx(x.id, { status: x.status, date: x.date, invoice_month: x.invoice_month }).catch(fail) } })
    } catch (e) { fail(e) }
  }
  const remove = (i: PlannedItem) => {
    if (!confirm(`Tirar “${i.tx.description}” dos programados?`)) return
    removeTx([i.tx.id]).then(() => toast.success('Removido.')).catch(fail)
  }

  const Row = ({ i }: { i: PlannedItem }) => {
    const x = i.tx
    const d = parts(x.date)
    const how = x.card_id ? data.cards.find((c) => c.id === x.card_id)?.name : x.account_id ? data.accounts.find((a) => a.id === x.account_id)?.name : null
    return (
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
        <div className={cn('grid size-12 shrink-0 place-items-center rounded-xl border text-center leading-none', i.late ? 'border-destructive/40 bg-destructive/10 text-negative' : 'bg-muted/50')}>
          <span className="text-base font-semibold">{d.d}</span>
          <span className="text-[10px] uppercase text-muted-foreground">{MONTHS_SHORT[d.m]}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{x.description}</p>
          <p className="truncate text-xs text-muted-foreground">
            {catLabel(x.category_id, idx)} · {i.late ? `era ${relDay(x.date)}` : i.days > 6 ? `em ${i.days} dias` : relDay(x.date)}{how ? ` · ${how}` : ''}
          </p>
          {!i.late && i.months > 1 && <p className="text-xs text-muted-foreground sm:hidden">guarde <Money value={i.perMonth} />/mês</p>}
          {x.notes && <p className="truncate text-xs text-muted-foreground">{x.notes}</p>}
        </div>
        <div className="text-right">
          <Money value={x.amount} className="text-sm font-semibold" />
          {!i.late && i.months > 1 && <p className="hidden text-xs text-muted-foreground sm:block">guarde <Money value={i.perMonth} />/mês</p>}
        </div>
        <div className="flex w-full shrink-0 justify-end gap-1 sm:w-auto">
          <Button variant="ghost" size="icon-sm" aria-label={`Já paguei ${x.description}`} title="Já comprei / paguei" onClick={() => paid(i)}><Check /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${x.description}`} title="Editar" onClick={() => openTx({ id: x.id })}><Pencil /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Remover ${x.description}`} title="Remover" onClick={() => remove(i)}><Trash2 /></Button>
        </div>
      </li>
    )
  }

  const months = new Map<string, PlannedItem[]>()
  for (const i of p.future) months.set(i.tx.date.slice(0, 7), [...(months.get(i.tx.date.slice(0, 7)) ?? []), i])

  return (
    <>
      <PageHeader title="Gastos programados" subtitle="Presentes, datas especiais e despesas que você já sabe que vão chegar." />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Panel title="Programar um gasto">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <Field label="O que é?"><Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: Presente do Henrique (afilhado)" maxLength={140} /></Field>
            <Field label="Quando?">
              <div className="flex flex-wrap gap-1.5">
                {occ.map((o) => (
                  <button key={o.key} type="button" onClick={() => pickOccasion(o.key)}
                    className={cn('rounded-full border px-3 py-1 text-xs transition-colors', occKey === o.key ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                    {o.label} · {parts(o.date).d}/{parts(o.date).m + 1}
                  </button>
                ))}
              </div>
              <Input type="date" className="mt-2" value={date} min={t} onChange={(e) => { setDate(e.target.value); setOccKey(null) }} aria-label="Data" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Valor (R$)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className={inputMoney} /></Field>
              <Field label="Pagar com">
                <NSelect value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">Ainda não sei</option>
                  {accounts.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}
                  {cards.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name} (cartão)</option>)}
                </NSelect>
              </Field>
            </div>
            <Field label="Categoria" hint={!cat && autoCat ? `Automática: ${catLabel(autoCat, idx)}` : undefined}>
              <NSelect value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">Automática</option>
                {expenseCats.map((c) => <option key={c.id} value={c.id}>{catLabel(c.id, idx)}</option>)}
              </NSelect>
            </Field>
            <Field label="Observação (opcional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: ele gosta de Lego" maxLength={500} /></Field>
            <Button type="submit" disabled={busy}><Plus /> Programar</Button>
            <p className="text-xs text-muted-foreground">Fica como gasto previsto: aparece no calendário, entra no “quanto posso gastar” do mês e você recebe lembretes 7 dias antes, na véspera e no dia.</p>
          </form>
        </Panel>

        <div className="grid content-start gap-4">
          {p.items.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
              <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Próximos 12 meses</p><Money value={p.totalYear} className="mt-1 block text-lg font-semibold" /></div>
              <div className="rounded-2xl border bg-card p-4"><p className="flex items-center gap-1 text-xs text-muted-foreground"><PiggyBank className="size-3.5" /> Guardar por mês</p><Money value={p.perMonth} className="mt-1 block text-lg font-semibold" /></div>
              <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Próximo</p><p className="mt-1 truncate text-sm font-semibold">{p.next ? p.next.tx.description : '—'}</p>{p.next && <p className="text-xs text-muted-foreground">{p.next.days > 6 ? `em ${p.next.days} dias` : relDay(p.next.tx.date)}</p>}</div>
            </div>
          )}
          {p.late.length > 0 && (
            <Panel title={`A data passou (${p.late.length})`}>
              <p className="-mt-2 mb-1 text-xs text-muted-foreground">Toque em ✓ se já comprou/pagou, no lápis para mudar a data, ou na lixeira se não vai mais acontecer.</p>
              <ul className="divide-y">{p.late.map((i) => <Row key={i.tx.id} i={i} />)}</ul>
            </Panel>
          )}
          {!p.future.length && !p.late.length ? (
            <EmptyState icon={Gift} title="Nada programado ainda" text="Anote gastos que você já sabe que vão acontecer: o presente do afilhado no Natal, aniversários, IPVA, viagens. O FINORA lembra você antes e mostra quanto guardar por mês." />
          ) : p.future.length > 0 && (
            <Panel title={<span className="flex items-center gap-2"><CalendarClock className="size-4" /> Próximos</span>}>
              {[...months.entries()].map(([m, list]) => (
                <section key={m} className="mb-2 last:mb-0">
                  <h3 className="mt-1 flex justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <span>{fmtMonth(`${m}-01`)}</span><span>{list.length} {plural(list.length, 'gasto', 'gastos')} · <Money value={list.reduce((a, i) => a + i.tx.amount, 0)} /></span>
                  </h3>
                  <ul className="divide-y">{list.map((i) => <Row key={i.tx.id} i={i} />)}</ul>
                </section>
              ))}
              {p.perMonth > 0 && <p className="mt-3 rounded-lg bg-accent p-3 text-sm text-accent-foreground">Para ter tudo pronto nas datas, separe cerca de <b><Money value={p.perMonth} /></b> por mês. Dica: crie uma meta em “Metas” e reserve esse valor.</p>}
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}
