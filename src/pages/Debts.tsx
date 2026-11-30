import { useMemo, useState } from 'react'
import { Check, Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { fail, useData } from '@/lib/store'
import { debtStatus, payoffOrder } from '@/lib/debts'
import { fmtDate, fmtMonth, parseMoney, plural, today } from '@/lib/format'
import { DEBT_KIND_LABEL, type Debt, type DebtKind } from '@/lib/types'
import { Bar, EmptyState, Field, Money, NSelect, PageHeader, Panel } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const CAT_BY_KIND: Partial<Record<DebtKind, string>> = { emprestimo: 'Empréstimo', financiamento: 'Financiamento', pessoa: 'Acordos', cartao: 'Acordos', cheque_especial: 'Empréstimo', outro: 'Acordos' }

export function Debts() {
  const { data, create, update, remove, addTx } = useData()
  const t = today()
  const [form, setForm] = useState<Partial<Debt> | null>(null)
  const [pay, setPay] = useState<Debt | null>(null)
  const list = useMemo(() => data.debts.filter((d) => !d.archived).map((d) => ({ d, s: debtStatus(d, data, t) })), [data, t])
  const total = list.reduce((a, x) => a + x.s.remaining, 0)
  const monthly = list.reduce((a, x) => a + (x.s.remaining > 0 ? x.d.monthly_payment ?? 0 : 0), 0)
  const order = payoffOrder(data, t)
  const accounts = data.accounts.filter((a) => !a.archived && a.kind !== 'investimento')

  return (
    <>
      <PageHeader title="Dívidas" subtitle="Empréstimos, financiamentos e acordos: quanto falta e quando acaba." actions={<Button onClick={() => setForm({ kind: 'emprestimo' })}><Plus /> Cadastrar dívida</Button>} />
      {!list.length ? (
        <EmptyState icon={Landmark} title="Nenhuma dívida cadastrada" text="Se você tem empréstimo, financiamento ou um acordo, cadastre aqui. O FINORA mostra quanto falta, quando termina e quanto de juros você ainda paga." action={<Button onClick={() => setForm({ kind: 'emprestimo' })}><Plus /> Cadastrar dívida</Button>} />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">Quanto ainda devo</p><Money value={total} className="mt-1 block text-2xl font-semibold" /></div>
            <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">Parcelas por mês</p><Money value={monthly} className="mt-1 block text-2xl font-semibold" /></div>
          </div>
          {order.length > 1 && (
            <p className="mb-4 rounded-xl bg-accent p-3 text-sm text-accent-foreground">Dica: se sobrar dinheiro, adiante primeiro <b>{order[0].d.name}</b>{order[0].d.interest_month ? ` (juros de ${String(order[0].d.interest_month).replace('.', ',')}% ao mês)` : ''}. Pagar a dívida de juros mais altos primeiro faz você pagar menos no total.</p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {list.map(({ d, s }) => (
              <Panel key={d.id} title={<span>{d.name} <span className="font-normal text-muted-foreground">· {DEBT_KIND_LABEL[d.kind]}{d.creditor ? ` · ${d.creditor}` : ''}</span></span>}
                action={<span className="flex"><Button variant="ghost" size="icon-sm" onClick={() => setForm(d)} aria-label="Editar"><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label="Excluir" onClick={() => confirm(`Excluir “${d.name}”? Os pagamentos já registrados continuam no extrato.`) && remove('debts', [d.id]).catch(fail)}><Trash2 /></Button></span>}>
                <div className="flex items-end justify-between"><div><p className="text-xs text-muted-foreground">Falta pagar</p><Money value={s.remaining} className="text-2xl font-semibold" /></div><p className="text-right text-xs text-muted-foreground">de <Money value={d.amount_total} /><br />já pago <Money value={s.paid} /></p></div>
                <Bar value={s.pct} className="mt-3" />
                <ul className="mt-3 grid gap-1 text-sm text-muted-foreground">
                  {d.monthly_payment ? <li>Parcela: <Money value={d.monthly_payment} className="text-foreground" />{d.due_day ? ` todo dia ${d.due_day}` : ''}</li> : <li>Cadastre o valor da parcela para eu estimar quando termina.</li>}
                  {s.months === Infinity && <li className="text-negative">A parcela não cobre nem os juros: a dívida cresce. Vale renegociar.</li>}
                  {s.months != null && Number.isFinite(s.months) && s.months > 0 && <li>Termina em cerca de <b className="text-foreground">{s.months} {plural(s.months, 'mês', 'meses')}</b>{s.end ? ` (${fmtMonth(s.end).toLowerCase()})` : ''}.</li>}
                  {s.interest ? <li>Juros que ainda vai pagar: cerca de <Money value={s.interest} className="text-foreground" />.</li> : null}
                  {s.lastPayment && <li>Último pagamento: {fmtDate(s.lastPayment.date)}.</li>}
                  {s.remaining <= 0 && <li className="font-medium text-positive">Quitada! 🎉</li>}
                </ul>
                {s.remaining > 0 && <Button className="mt-3" size="sm" onClick={() => setPay(d)}><Check /> Registrar pagamento</Button>}
                {s.remaining <= 0 && <Button className="mt-3" size="sm" variant="outline" onClick={() => update('debts', d.id, { archived: true }).catch(fail)}>Arquivar</Button>}
              </Panel>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">“Falta pagar” = valor cadastrado − pagamentos registrados. O prazo e os juros são estimativas com a taxa informada; confira o saldo exato com o credor.</p>
        </>
      )}

      <DebtForm value={form} onClose={() => setForm(null)} onSave={async (v) => {
        try {
          if (v.id) await update('debts', v.id, v)
          else await create('debts', [v])
          toast.success('Dívida salva.')
          setForm(null)
        } catch (e) { fail(e) }
      }} />
      <PayDialog debt={pay} accounts={accounts} onClose={() => setPay(null)} onPay={async (amount, accountId, date) => {
        if (!pay) return
        const root = data.categories.find((c) => !c.parent_id && c.name === 'Dívidas')
        const sub = root && data.categories.find((c) => c.parent_id === root.id && c.name === CAT_BY_KIND[pay.kind])
        try {
          await addTx({ type: 'despesa', description: `Parcela ${pay.name}`, amount, date, category_id: sub?.id ?? root?.id ?? null, account_id: accountId || null, card_id: null, payment_method: 'boleto', status: 'pago', installments: 1, recurrence: 'nenhuma', debt_id: pay.id })
          toast.success('Pagamento registrado: entrou no extrato e abateu a dívida.')
          setPay(null)
        } catch (e) { fail(e) }
      }} />
    </>
  )
}

function DebtForm({ value, onClose, onSave }: { value: Partial<Debt> | null; onClose: () => void; onSave: (v: Partial<Debt>) => void }) {
  const [v, setV] = useState<Record<string, string>>({})
  const open = !!value
  const key = value?.id ?? (open ? 'novo' : '')
  const [lastKey, setLastKey] = useState('')
  if (key !== lastKey) {
    setLastKey(key)
    setV({ name: value?.name ?? '', creditor: value?.creditor ?? '', kind: value?.kind ?? 'emprestimo', total: value?.amount_total ? String(value.amount_total).replace('.', ',') : '', monthly: value?.monthly_payment ? String(value.monthly_payment).replace('.', ',') : '', rate: value?.interest_month != null ? String(value.interest_month).replace('.', ',') : '', due: value?.due_day ? String(value.due_day) : '' })
  }
  const set = (k: string) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }))
  const submit = () => {
    const total = parseMoney(v.total), monthly = parseMoney(v.monthly), rate = v.rate ? parseMoney(v.rate) : null, due = v.due ? +v.due : null
    if (!v.name.trim()) return toast.error('Dê um nome para a dívida.')
    if (!(total > 0)) return toast.error('Informe quanto você deve hoje.')
    if (rate != null && !(rate >= 0 && rate <= 30)) return toast.error('Juros ao mês entre 0% e 30%.')
    if (due != null && !(due >= 1 && due <= 31)) return toast.error('Dia do vencimento entre 1 e 31.')
    onSave({ ...(value?.id ? { id: value.id } : {}), name: v.name.trim().slice(0, 80), creditor: v.creditor.trim() || null, kind: v.kind as DebtKind, amount_total: total, monthly_payment: monthly > 0 ? monthly : null, interest_month: rate, due_day: due })
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{value?.id ? 'Editar dívida' : 'Cadastrar dívida'}</DialogTitle><DialogDescription>Use os números do contrato ou do aplicativo do banco.</DialogDescription></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <Field label="Nome"><Input value={v.name ?? ''} onChange={set('name')} placeholder="Ex.: Empréstimo do carro" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo"><NSelect value={v.kind ?? 'emprestimo'} onChange={set('kind')}>{(Object.keys(DEBT_KIND_LABEL) as DebtKind[]).map((k) => <option key={k} value={k}>{DEBT_KIND_LABEL[k]}</option>)}</NSelect></Field>
            <Field label="Com quem (opcional)"><Input value={v.creditor ?? ''} onChange={set('creditor')} placeholder="Banco, loja, pessoa" /></Field>
            <Field label="Quanto devo hoje (R$)"><Input inputMode="decimal" value={v.total ?? ''} onChange={set('total')} /></Field>
            <Field label="Parcela por mês (R$)"><Input inputMode="decimal" value={v.monthly ?? ''} onChange={set('monthly')} /></Field>
            <Field label="Juros ao mês (%)" hint="Opcional"><Input inputMode="decimal" value={v.rate ?? ''} onChange={set('rate')} placeholder="Ex.: 2,5" /></Field>
            <Field label="Dia do vencimento"><Input type="number" min={1} max={31} value={v.due ?? ''} onChange={set('due')} /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit">Salvar</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PayDialog({ debt, accounts, onClose, onPay }: { debt: Debt | null; accounts: { id: string; name: string }[]; onClose: () => void; onPay: (amount: number, accountId: string, date: string) => void }) {
  const [amount, setAmount] = useState('')
  const [acc, setAcc] = useState('')
  const [date, setDate] = useState(today())
  const [last, setLast] = useState<string | null>(null)
  if ((debt?.id ?? null) !== last) { setLast(debt?.id ?? null); setAmount(debt?.monthly_payment ? String(debt.monthly_payment).replace('.', ',') : ''); setAcc(accounts[0]?.id ?? ''); setDate(today()) }
  return (
    <Dialog open={!!debt} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>Pagamento · {debt?.name}</DialogTitle><DialogDescription>Entra no extrato como saída e abate a dívida.</DialogDescription></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const n = parseMoney(amount); if (n > 0) onPay(n, acc, date); else toast.error('Informe o valor.') }}>
          <Field label="Valor (R$)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
          <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Saiu de"><NSelect value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">Não informar</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NSelect></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit"><Check /> Registrar</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
