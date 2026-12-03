import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Check, Mic, Pencil, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { cardLabel } from '@/lib/txlabels'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NSelect, Seg } from '@/components/bits'
import { useStore, fail } from '@/lib/store'
import type { PayMethod, Recurrence, Tx, TxStatus, TxType } from '@/lib/types'
import { PAY_LABEL } from '@/lib/types'
import { brl, fmtDate, parseMoney, today } from '@/lib/format'
import { suggestCategory } from '@/lib/categorize'
import { catIndex, catLabel, invoiceMonthFor } from '@/lib/finance'
import { parseNatural, type Parsed } from '@/lib/nlp'
import type { TxInput } from '@/lib/txbuild'

export type TxPreset = Partial<TxInput> & { id?: string }

const Ctx = createContext<{ openTx: (p?: TxPreset) => void; openQuick: () => void }>({ openTx: () => {}, openQuick: () => {} })
export const useTxDialog = () => useContext(Ctx)

export function TxDialogProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<TxPreset | null>(null)
  const [quick, setQuick] = useState(false)
  return (
    <Ctx.Provider value={{ openTx: (p) => { setQuick(false); setPreset(p ?? {}) }, openQuick: () => setQuick(true) }}>
      {children}
      <TxDialog preset={preset} onClose={() => setPreset(null)} />
      <QuickDialog open={quick} onClose={() => setQuick(false)} onEdit={(p) => { setQuick(false); setPreset(p) }} />
    </Ctx.Provider>
  )
}

/** Opções de "pago com": contas e cartões. Valor "a:<id>" ou "c:<id>". */
function useSources() {
  const { data } = useStore()
  return useMemo(() => [
    ...(data?.accounts ?? []).filter((a) => !a.archived).map((a) => ({ value: `a:${a.id}`, label: a.name })),
    ...(data?.cards ?? []).filter((c) => !c.archived).map((c) => ({ value: `c:${c.id}`, label: cardLabel(c.name) })),
  ], [data])
}

function CategorySelect({ value, onChange, type }: { value: string; onChange: (v: string) => void; type: TxType }) {
  const { data } = useStore()
  const cats = data?.categories ?? []
  const roots = cats.filter((c) => !c.parent_id && (type === 'receita' ? c.kind === 'receita' : c.kind !== 'receita')).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return (
    <NSelect value={value} onChange={(e) => onChange(e.target.value)} aria-label="Categoria">
      <option value="">Sem categoria</option>
      {roots.map((r) => [
        <option key={r.id} value={r.id}>{r.name}</option>,
        ...cats.filter((c) => c.parent_id === r.id).map((s) => <option key={s.id} value={s.id}>{`  ${r.name} › ${s.name}`}</option>),
      ])}
    </NSelect>
  )
}

function TxDialog({ preset, onClose }: { preset: TxPreset | null; onClose: () => void }) {
  const { data, addTx, updateTx, removeTx } = useStore()
  const sources = useSources()
  const editing = preset?.id ? data?.transactions.find((x) => x.id === preset.id) ?? null : null
  const [type, setType] = useState<TxType>('despesa')
  const [refund, setRefund] = useState(false) // estorno = dinheiro de volta (entrada, inclusive no cartão)
  const [time, setTime] = useState('')
  const [amount, setAmount] = useState('')
  const [desc, setDesc] = useState('')
  const [date, setDate] = useState(today())
  const [cat, setCat] = useState('')
  const [catAuto, setCatAuto] = useState(false)
  const [source, setSource] = useState('')
  const [toAcc, setToAcc] = useState('')
  const [method, setMethod] = useState<PayMethod>('pix')
  const [status, setStatus] = useState<TxStatus>('pago')
  const [inst, setInst] = useState('1')
  const [rec, setRec] = useState<Recurrence>('nenhuma')
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!preset || !data) return
    const x: Partial<Tx> & TxPreset = editing ?? preset
    const t = (x.type === 'pagamento_fatura' ? 'despesa' : x.type) ?? 'despesa'
    setType(t as TxType)
    setRefund(!!(x.type === 'receita' && x.card_id))
    setTime(x.time ? x.time.slice(0, 5) : '')
    setAmount(x.amount ? String(x.amount).replace('.', ',') : '')
    setDesc(x.description ?? '')
    setDate(x.date ?? today())
    setCat(x.category_id ?? '')
    setCatAuto(false)
    const firstAcc = data.accounts.find((a) => !a.archived && a.kind !== 'investimento')
    setSource(x.card_id ? `c:${x.card_id}` : x.account_id ? `a:${x.account_id}` : firstAcc ? `a:${firstAcc.id}` : sources[0]?.value ?? '')
    setToAcc(x.to_account_id ?? '')
    setMethod((x.payment_method as PayMethod) ?? (x.card_id ? 'credito' : 'pix'))
    setStatus(x.status ?? 'pago')
    setInst(String(preset.installments ?? 1))
    setRec(preset.recurrence ?? 'nenhuma')
    setNotes(x.notes ?? '')
    setErr('')
  }, [preset]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null
  const isCard = source.startsWith('c:')
  const sourceId = source.slice(2)
  const onDesc = (v: string) => {
    setDesc(v)
    if (!cat || catAuto) {
      const s = suggestCategory(v, type, data)
      setCat(s ?? '')
      setCatAuto(!!s)
    }
  }
  const nInst = Math.max(1, Math.min(120, parseInt(inst || '1', 10) || 1))
  const value = parseMoney(amount)

  const submit = async () => {
    if (!(value > 0)) return setErr('Informe um valor maior que zero.')
    if (!desc.trim()) return setErr('Escreva uma descrição.')
    if (type === 'transferencia' && (!sourceId || !toAcc || sourceId === toAcc || isCard)) return setErr('Escolha duas contas diferentes para a transferência.')
    setBusy(true)
    try {
      if (editing) {
        const card = isCard ? data.cards.find((c) => c.id === sourceId) : null
        await updateTx(editing.id, {
          type: editing.type === 'pagamento_fatura' ? 'pagamento_fatura' : type, description: desc.trim(), amount: Math.round(value * 100) / 100, date,
          category_id: type === 'transferencia' ? null : cat || null,
          account_id: isCard ? null : sourceId || null, card_id: card ? card.id : editing.type === 'pagamento_fatura' ? editing.card_id : null,
          to_account_id: type === 'transferencia' ? toAcc : null,
          invoice_month: card ? (editing.card_id === card.id && editing.invoice_month ? editing.invoice_month : invoiceMonthFor(card, date)) : editing.invoice_month,
          payment_method: card ? 'credito' : method, status: card ? (editing.status === 'previsto' && editing.card_id ? 'previsto' : 'pago') : status, notes: notes.trim() || null, time: time ? `${time}:00` : null,
        })
        toast.success('Movimentação atualizada.')
      } else {
        const created = await addTx({
          type, description: desc.trim(), amount: value, date, category_id: type === 'transferencia' ? null : cat || null,
          account_id: isCard ? null : sourceId || null, to_account_id: type === 'transferencia' ? toAcc : null,
          card_id: isCard ? sourceId : null, payment_method: isCard ? 'credito' : type === 'transferencia' ? 'transferencia' : method,
          status: isCard ? 'pago' : status, installments: type === 'despesa' ? nInst : 1, recurrence: type === 'transferencia' || nInst > 1 ? 'nenhuma' : rec, notes: notes.trim() || null,
          time: time ? `${time}:00` : null,
        })
        const ids = created.map((c) => c.id)
        toast.success(created.length > 1 ? `${created.length} lançamentos criados.` : 'Movimentação registrada.', {
          action: { label: 'Desfazer', onClick: () => removeTx(ids).catch(fail) },
        })
      }
      onClose()
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  return (
    <Dialog open={!!preset} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar movimentação' : 'Adicionar movimentação'}</DialogTitle>
          {editing?.installment_total && <DialogDescription>Parcela {editing.installment_no}/{editing.installment_total}: as outras parcelas não mudam.</DialogDescription>}
          {editing?.recurrence !== 'nenhuma' && editing && <DialogDescription>Recorrente: esta alteração vale só para esta ocorrência.</DialogDescription>}
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
          {(!editing || editing.type !== 'pagamento_fatura') && (
            <Seg value={refund ? 'estorno' : type} onChange={(v) => {
              const isRefund = v === 'estorno'
              setRefund(isRefund); setType(isRefund ? 'receita' : (v as TxType)); setCatAuto(false)
              if (!isRefund && v !== 'despesa' && source.startsWith('c:')) { const a = data.accounts.find((x) => !x.archived && x.kind !== 'investimento'); setSource(a ? `a:${a.id}` : '') }
              if (isRefund) { const r = data.categories.find((c) => !c.parent_id && c.name === 'Reembolsos'); setCat(r?.id ?? '') } else setCat('')
            }} className="w-full max-sm:grid max-sm:grid-cols-2 [&>button]:flex-1"
              options={[{ value: 'despesa', label: 'Saída' }, { value: 'receita', label: 'Entrada' }, { value: 'transferencia', label: 'Transferência' }, { value: 'estorno', label: 'Estorno' }]} />
          )}
          {refund && <p className="-mt-2 text-xs text-muted-foreground">Estorno é dinheiro de volta de uma compra. Se foi no cartão, escolha o cartão: abate a fatura e não conta como dinheiro que entrou.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Valor (R$)">
              <Input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className="tnum text-lg font-semibold" />
            </Field>
            <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
            <Field label="Horário (opcional)" className="col-span-2 sm:col-span-1"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="sm:w-28" /></Field>
          </div>
          <Field label="Descrição"><Input value={desc} onChange={(e) => onDesc(e.target.value)} placeholder={refund ? 'Ex.: Estorno da loja X' : type === 'receita' ? 'Ex.: Salário' : 'Ex.: Mercado, Uber, Netflix'} maxLength={140} /></Field>
          {type !== 'transferencia' && (
            <Field label="Categoria" hint={catAuto ? <span className="inline-flex items-center gap-1 text-primary"><Sparkles className="size-3" /> Sugerida automaticamente — confira.</span> : undefined}>
              <CategorySelect value={cat} onChange={(v) => { setCat(v); setCatAuto(false) }} type={type} />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={type === 'transferencia' ? 'De' : refund ? 'Voltou para' : type === 'receita' ? 'Recebido em' : 'Pago com'}>
              <NSelect value={source} onChange={(e) => setSource(e.target.value)}>
                {!sources.length && <option value="">Cadastre uma conta</option>}
                {sources.filter((s) => type === 'despesa' || refund || s.value.startsWith('a:')).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </NSelect>
            </Field>
            {type === 'transferencia' ? (
              <Field label="Para">
                <NSelect value={toAcc} onChange={(e) => setToAcc(e.target.value)}>
                  <option value="">Escolha a conta</option>
                  {data.accounts.filter((a) => !a.archived && `a:${a.id}` !== source).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </NSelect>
              </Field>
            ) : isCard ? (
              <Field label="Forma"><Input value="Cartão de crédito" disabled /></Field>
            ) : (
              <Field label="Forma de pagamento">
                <NSelect value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                  {(Object.keys(PAY_LABEL) as PayMethod[]).filter((m) => m !== 'credito').map((m) => <option key={m} value={m}>{PAY_LABEL[m]}</option>)}
                </NSelect>
              </Field>
            )}
          </div>
          {type !== 'transferencia' && !isCard && (
            <Field label="Situação">
              <Seg value={status} onChange={setStatus} className="w-full [&>button]:flex-1"
                options={[{ value: 'pago', label: type === 'receita' ? 'Recebido' : 'Pago' }, { value: 'pendente', label: type === 'receita' ? 'Para receber' : 'Para pagar' }, { value: 'previsto', label: 'Previsto' }]} />
            </Field>
          )}
          {!editing && type !== 'transferencia' && (
            <div className="grid grid-cols-2 gap-3">
              {type === 'despesa' && (
                <Field label="Parcelas" hint={nInst > 1 && value > 0 ? `${nInst}x de ${brl(Math.floor((value * 100) / nInst) / 100)}` : 'Valor total da compra'}>
                  <Input type="number" min={1} max={120} value={inst} onChange={(e) => setInst(e.target.value)} />
                </Field>
              )}
              <Field label="Repetir" hint={rec !== 'nenhuma' ? 'Cria as próximas ocorrências como previstas.' : undefined}>
                <NSelect value={nInst > 1 ? 'nenhuma' : rec} disabled={nInst > 1} onChange={(e) => setRec(e.target.value as Recurrence)}>
                  <option value="nenhuma">Não repete</option>
                  <option value="mensal">Todo mês</option>
                  <option value="semanal">Toda semana</option>
                  <option value="anual">Todo ano</option>
                </NSelect>
              </Field>
            </div>
          )}
          {isCard && data.cards.find((c) => c.id === sourceId) && (
            <p className="-mt-2 text-xs text-muted-foreground">Entra na fatura de {fmtDate(invoiceMonthFor(data.cards.find((c) => c.id === sourceId)!, date)).slice(3)}. A compra conta como despesa; o pagamento da fatura não é contado de novo.</p>
          )}
          <Field label="Observações (opcional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} /></Field>
          {err && <p className="text-sm text-negative" role="alert">{err}</p>}
          <div className="sticky -bottom-4 -mx-4 -mb-4 flex justify-end gap-2 border-t bg-popover px-4 py-3">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" size="lg" disabled={busy}>{editing ? 'Salvar' : 'Registrar'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const EXAMPLES = ['Gastei 30 reais no mercado', 'Recebi 800 reais de um cliente', 'Comprei uma televisão em 10 parcelas de 200 reais', 'Uber 25 ontem']

// Reconhecimento de voz do navegador (Safari/Chrome). Só liga quando você toca no microfone.
type SR = { lang: string; interimResults: boolean; maxAlternatives: number; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
const SpeechRec = (globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
  ?? (globalThis as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition

function QuickDialog({ open, onClose, onEdit }: { open: boolean; onClose: () => void; onEdit: (p: TxPreset) => void }) {
  const { data, addTx, removeTx } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [byVoice, setByVoice] = useState(false)
  useEffect(() => { if (open) { setText(''); setByVoice(false) } }, [open])
  const listen = () => {
    if (!SpeechRec) return toast.error('Este navegador não reconhece voz. Use o teclado (no iPhone, o microfone do teclado também funciona).')
    const r = new SpeechRec()
    r.lang = 'pt-BR'; r.interimResults = false; r.maxAlternatives = 1
    r.onresult = (e) => { const said = e.results[0]?.[0]?.transcript ?? ''; if (said) { setText(said); setByVoice(true) } }
    r.onerror = (e) => { if (e.error === 'not-allowed') toast.error('Permita o uso do microfone para registrar por voz.') }
    r.onend = () => setListening(false)
    setListening(true)
    try { r.start() } catch { setListening(false) }
  }
  const parsed: Parsed | null = useMemo(() => (data && text.trim() ? parseNatural(text, data) : null), [text, data])
  if (!data) return null
  const idx = catIndex(data.categories)
  const toPreset = (p: Parsed): TxPreset => ({
    type: p.type, amount: p.amount ?? undefined, description: p.description, date: p.date, category_id: p.categoryId,
    account_id: p.accountId, card_id: p.cardId, payment_method: p.paymentMethod, status: p.status, installments: p.installments,
  })
  const confirm = async () => {
    if (!parsed?.amount) return
    setBusy(true)
    try {
      const created = await addTx({
        type: parsed.type, description: parsed.description, amount: parsed.amount, date: parsed.date, category_id: parsed.categoryId,
        account_id: parsed.accountId, card_id: parsed.cardId, payment_method: parsed.cardId ? 'credito' : parsed.paymentMethod ?? 'pix',
        status: parsed.status, installments: parsed.installments, recurrence: 'nenhuma', source: byVoice ? 'voz' : 'texto',
      })
      const ids = created.map((c) => c.id)
      toast.success(`${parsed.type === 'receita' ? 'Entrada' : 'Saída'} de ${brl(parsed.amount)} registrada.`, { action: { label: 'Desfazer', onClick: () => removeTx(ids).catch(fail) } })
      setText('')
      onClose()
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const where = parsed?.cardId ? cardLabel(data.cards.find((c) => c.id === parsed.cardId)?.name) : data.accounts.find((a) => a.id === parsed?.accountId)?.name ?? 'Sem conta'

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Adicionar movimentação</DialogTitle>
          <DialogDescription>Escreva ou fale do seu jeito. Eu mostro o que entendi antes de salvar.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); confirm() }} className="grid gap-3">
          <div className="flex gap-2">
            <Input autoFocus value={text} onChange={(e) => { setText(e.target.value); setByVoice(false) }} placeholder="Ex.: Gastei 30 reais no mercado" className="h-12 text-base" aria-label="Descreva a movimentação" enterKeyHint="done" />
            <Button type="button" size="icon" variant={listening ? 'default' : 'outline'} className={cn('size-12 shrink-0', listening && 'animate-pulse')} onClick={listen} aria-label="Falar em vez de digitar" title="Falar"><Mic /></Button>
          </div>
          {listening && <p className="text-sm text-primary">Ouvindo… fale, por exemplo: “gastei trinta reais no mercado”.</p>}
          {!text && (
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => setText(ex)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted">{ex}</button>)}
            </div>
          )}
          {parsed && (
            <div className="rounded-xl border bg-muted/40 p-3 text-sm animate-in fade-in-0">
              <div className="mb-2 flex items-center gap-2 font-medium">
                {parsed.type === 'receita' ? <TrendingUp className="size-4 text-positive" /> : <TrendingDown className="size-4 text-negative" />}
                {parsed.type === 'receita' ? 'Entrada' : 'Saída'} · {parsed.amount ? brl(parsed.amount) : <span className="text-warning-ink">falta o valor</span>}
                {parsed.installments > 1 && parsed.amount ? <span className="text-muted-foreground">em {parsed.installments}x de {brl(parsed.amount / parsed.installments)}</span> : null}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted-foreground">
                <dt>Descrição</dt><dd className="text-foreground">{parsed.description}</dd>
                <dt>Categoria</dt><dd className="text-foreground">{catLabel(parsed.categoryId, idx)}</dd>
                <dt>Data</dt><dd className="text-foreground">{fmtDate(parsed.date)}{parsed.status !== 'pago' ? ' · a pagar' : ''}</dd>
                <dt>{parsed.type === 'receita' ? 'Recebido em' : 'Pago com'}</dt><dd className="text-foreground">{where}{parsed.paymentMethod && !parsed.cardId ? ` · ${PAY_LABEL[parsed.paymentMethod]}` : ''}</dd>
              </dl>
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(parsed ? toPreset(parsed) : { type: 'despesa' })}><Pencil /> {parsed ? 'Ajustar detalhes' : 'Formulário completo'}</Button>
              {!parsed && <Button type="button" variant="ghost" size="sm" onClick={() => onEdit({ type: 'transferencia' })}><ArrowLeftRight /> Transferência</Button>}
            </div>
            <Button type="submit" size="lg" disabled={!parsed?.amount || busy}><Check /> Confirmar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
