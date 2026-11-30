import { useState } from 'react'
import { ArrowLeft, ArrowRight, Banknote, Building2, Check, FileUp, MessageSquareText, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/bits'
import { Mark } from '@/components/Logo'
import { BANKS } from '@/lib/notify-parser'
import type { Account } from '@/lib/types'
import { addMonths, daysIn, parseMoney, parts, today, ymd } from '@/lib/format'
import { cn } from '@/lib/utils'

interface BankRow { name: string; balance: string; card: boolean; closing: string; due: string; limit: string }
type Capture = 'anotar' | 'importar' | 'automatico' | 'conectar'
const CAPTURE: { id: Capture; icon: typeof FileUp; title: string; text: string; soon?: boolean }[] = [
  { id: 'anotar', icon: MessageSquareText, title: 'Eu anoto rapidinho', text: 'Escreva ou fale: “gastei 30 no mercado”. O FINORA entende e organiza.' },
  { id: 'importar', icon: FileUp, title: 'Importar o extrato do banco', text: 'Baixe o arquivo (OFX ou CSV) no app do banco e envie aqui.' },
  { id: 'automatico', icon: Smartphone, title: 'Registro automático', text: 'iPhone: compras com Apple Pay entram sozinhas por um Atalho. Android: app complementar em preparação.' },
  { id: 'conectar', icon: Building2, title: 'Conectar meu banco', text: 'Open Finance: ainda não disponível (depende de contratação).', soon: true },
]

export function Onboarding() {
  const { data, create, saveProfile, addTx } = useData()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(data.profile.display_name ?? '')
  const [banks, setBanks] = useState<BankRow[]>([])
  const [other, setOther] = useState('')
  const [cash, setCash] = useState(true)
  const [cashBal, setCashBal] = useState('')
  const [capture, setCapture] = useState<Capture[]>(['anotar'])
  const [income, setIncome] = useState('')
  const [payDay, setPayDay] = useState('5')
  const [busy, setBusy] = useState(false)

  const toggleBank = (n: string) => setBanks((p) => (p.some((b) => b.name === n) ? p.filter((b) => b.name !== n) : [...p, { name: n, balance: '', card: false, closing: '3', due: '10', limit: '' }]))
  const setBank = (i: number, patch: Partial<BankRow>) => setBanks((p) => p.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  const addOther = () => { const n = other.trim(); if (n && !banks.some((b) => b.name.toLowerCase() === n.toLowerCase())) { toggleBank(n); setOther('') } }

  const finish = async () => {
    setBusy(true)
    try {
      const rows = banks.map((b) => ({ name: b.name.slice(0, 60), kind: 'corrente', opening_balance: parseMoney(b.balance) || 0 }))
      if (cash) rows.push({ name: 'Dinheiro', kind: 'dinheiro', opening_balance: parseMoney(cashBal) || 0 })
      if (!rows.length) rows.push({ name: 'Conta principal', kind: 'corrente', opening_balance: 0 })
      const accs = await create<Account>('accounts', rows)
      const main = accs.find((a) => a.kind === 'corrente') ?? accs[0]
      const cards = banks.filter((b) => b.card).map((b) => ({
        name: `Cartão ${b.name}`.slice(0, 60), limit_amount: parseMoney(b.limit) || 0,
        closing_day: Math.min(31, Math.max(1, +b.closing || 3)), due_day: Math.min(31, Math.max(1, +b.due || 10)),
        pay_account_id: accs.find((a) => a.name === b.name)?.id ?? main?.id ?? null,
      }))
      if (cards.length) await create('cards', cards)
      const inc = parseMoney(income)
      if (inc > 0 && main) {
        const t = today(), { y, m, d } = parts(t)
        const day = Math.min(Math.max(1, +payDay || 5), 28)
        const first = d < day ? ymd(y, m, day) : addMonths(ymd(y, m, Math.min(day, daysIn(y, m))), 1)
        const salary = data.categories.find((c) => c.name === 'Salário' && !c.parent_id)
        await addTx({ type: 'receita', description: 'Salário', amount: inc, date: first, category_id: salary?.id ?? null, account_id: main.id, card_id: null, payment_method: 'transferencia', status: 'previsto', installments: 1, recurrence: 'mensal', source: 'recorrencia' })
      }
      await saveProfile({ display_name: name.trim() || null, monthly_income: inc > 0 ? inc : data.profile.monthly_income, onboarded: true, settings: { ...data.profile.settings, capture } as typeof data.profile.settings })
      toast.success('Tudo pronto! O FINORA já está organizando seu dinheiro.')
      if (capture.includes('importar')) location.hash = '#/extrato?importar=1'
      else if (capture.includes('automatico')) location.hash = '#/automacoes'
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const steps = ['Seus bancos', 'Como registrar', 'Saldos', 'Pronto']
  const last = steps.length - 1
  return (
    <div className="flex min-h-dvh items-start justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10 safe-top">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center gap-3"><Mark /><span className="font-semibold tracking-[0.12em]">FINORA</span></div>
        <ol className="mb-6 flex gap-2" aria-label="Etapas">
          {steps.map((s, i) => (
            <li key={s} className="flex-1">
              <div className={`h-1.5 rounded-full ${i <= step ? 'bg-primary' : 'bg-muted'}`} />
              <span className={`mt-1.5 block text-xs ${i === step ? 'font-medium' : 'text-muted-foreground'}`}>{s}</span>
            </li>
          ))}
        </ol>
        <div className="rounded-2xl border bg-card p-6 shadow-sm animate-in fade-in-0 slide-in-from-right-2" key={step}>
          {step === 0 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Quais bancos você usa?</h1><p className="text-sm text-muted-foreground">Toque em todos que você tem. Dá para mudar depois.</p></div>
              <div className="flex flex-wrap gap-2">
                {BANKS.map((b) => {
                  const on = banks.some((x) => x.name === b.name)
                  return <button key={b.id} onClick={() => toggleBank(b.name)} className={cn('rounded-full border px-3.5 py-2 text-sm transition', on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{on && <Check className="mr-1 inline size-3.5" />}{b.name}</button>
                })}
                {banks.filter((b) => !BANKS.some((x) => x.name === b.name)).map((b) => <button key={b.name} onClick={() => toggleBank(b.name)} className="rounded-full border border-primary bg-primary px-3.5 py-2 text-sm text-primary-foreground"><Check className="mr-1 inline size-3.5" />{b.name}</button>)}
              </div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addOther() }}><Input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Outro banco ou carteira" maxLength={60} /><Button type="submit" variant="outline">Adicionar</Button></form>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} className="size-4 accent-[var(--primary)]" /><Banknote className="size-4" /> Também guardo dinheiro em espécie</label>
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-3">
              <div><h1 className="text-xl font-semibold">Como quer registrar suas movimentações?</h1><p className="text-sm text-muted-foreground">Pode escolher mais de um. Você muda quando quiser.</p></div>
              {CAPTURE.map((c) => {
                const on = capture.includes(c.id)
                return (
                  <button key={c.id} disabled={c.soon} onClick={() => setCapture((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                    className={cn('flex gap-3 rounded-xl border p-3.5 text-left transition', on && 'border-primary bg-accent', c.soon ? 'opacity-55' : 'hover:border-primary/40')}>
                    <c.icon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span className="flex-1"><b className="block">{c.title}{c.soon && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">em breve</span>}</b><span className="text-sm text-muted-foreground">{c.text}</span></span>
                    {on && <Check className="size-5 shrink-0 text-primary" />}
                  </button>
                )
              })}
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Quanto tem em cada um hoje?</h1><p className="text-sm text-muted-foreground">Opcional, mas deixa o “quanto eu tenho” certinho. Olhe no app do banco.</p></div>
              {!banks.length && !cash && <p className="text-sm text-muted-foreground">Você não escolheu bancos. Vou criar uma “Conta principal” que você pode renomear.</p>}
              {banks.map((b, i) => (
                <div key={b.name} className="grid gap-2 rounded-xl border p-3">
                  <div className="grid grid-cols-[1fr_140px] items-end gap-2">
                    <span className="font-medium">{b.name}</span>
                    <Input inputMode="decimal" value={b.balance} onChange={(e) => setBank(i, { balance: e.target.value })} placeholder="Saldo R$" aria-label={`Saldo no ${b.name}`} className="tnum" />
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={b.card} onChange={(e) => setBank(i, { card: e.target.checked })} className="size-4 accent-[var(--primary)]" /> Tenho cartão de crédito do {b.name}</label>
                  {b.card && (
                    <div className="grid grid-cols-3 gap-2">
                      <Field label="Fecha dia"><Input type="number" min={1} max={31} value={b.closing} onChange={(e) => setBank(i, { closing: e.target.value })} /></Field>
                      <Field label="Vence dia"><Input type="number" min={1} max={31} value={b.due} onChange={(e) => setBank(i, { due: e.target.value })} /></Field>
                      <Field label="Limite"><Input inputMode="decimal" value={b.limit} onChange={(e) => setBank(i, { limit: e.target.value })} className="tnum" /></Field>
                    </div>
                  )}
                </div>
              ))}
              {cash && <div className="grid grid-cols-[1fr_140px] items-center gap-2 rounded-xl border p-3"><span className="font-medium">Dinheiro em espécie</span><Input inputMode="decimal" value={cashBal} onChange={(e) => setCashBal(e.target.value)} placeholder="R$" className="tnum" aria-label="Dinheiro em espécie" /></div>}
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Quase lá!</h1><p className="text-sm text-muted-foreground">Dois detalhes opcionais para as contas ficarem mais certas.</p></div>
              <Field label="Como quer ser chamado?"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
              <div className="grid grid-cols-[1fr_120px] gap-3">
                <Field label="Quanto você recebe por mês? (opcional)" hint="Se informar, eu prevejo o salário todo mês."><Input inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="R$" className="tnum" /></Field>
                <Field label="Dia que recebe"><Input type="number" min={1} max={28} value={payDay} onChange={(e) => setPayDay(e.target.value)} /></Field>
              </div>
            </div>
          )}
          <div className="mt-6 flex items-center justify-between gap-2">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ArrowLeft /> Voltar</Button>
            {step < last ? (
              <div className="flex gap-2">
                {step === 2 && <Button variant="ghost" onClick={() => setStep(last)}>Pular</Button>}
                <Button size="lg" onClick={() => setStep((s) => s + 1)}>Continuar <ArrowRight /></Button>
              </div>
            ) : <Button size="lg" onClick={finish} disabled={busy}><Check /> Começar a usar</Button>}
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">O FINORA nunca pede a senha do seu banco.</p>
      </div>
    </div>
  )
}
