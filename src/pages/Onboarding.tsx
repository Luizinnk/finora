import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, NSelect, Seg } from '@/components/bits'
import { Mark } from '@/components/Logo'
import { ACCOUNT_KIND_LABEL, type AccountKind, type Account, type Card } from '@/lib/types'
import { addMonths, brl, daysIn, parseMoney, parts, today, ymd } from '@/lib/format'

interface AccRow { name: string; kind: AccountKind; balance: string }
interface CardRow { name: string; limit: string; closing: string; due: string }

export function Onboarding() {
  const { data, create, saveProfile, addTx } = useData()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(data.profile.display_name ?? '')
  const [incomeType, setIncomeType] = useState<'fixa' | 'variavel'>('fixa')
  const [income, setIncome] = useState('')
  const [payDay, setPayDay] = useState('5')
  const [autoSalary, setAutoSalary] = useState(true)
  const [accs, setAccs] = useState<AccRow[]>([{ name: 'Conta principal', kind: 'corrente', balance: '' }])
  const [cards, setCards] = useState<CardRow[]>([])
  const [goal, setGoal] = useState<'reserva' | 'outro' | 'nenhum'>('reserva')
  const [goalName, setGoalName] = useState('')
  const [goalTarget, setGoalTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const inc = parseMoney(income) || 0
  const reserveSuggestion = Math.ceil((inc * 0.5 * 6) / 100) * 100

  const next = () => {
    setErr('')
    if (step === 0 && !(inc >= 0)) return setErr('Informe a renda mensal (pode ser aproximada).')
    if (step === 1 && !accs.some((a) => a.name.trim())) return setErr('Cadastre pelo menos uma conta.')
    if (step === 2 && cards.some((c) => c.name.trim() && (!(+c.closing >= 1 && +c.closing <= 31) || !(+c.due >= 1 && +c.due <= 31)))) return setErr('Os dias de fechamento e vencimento devem ser entre 1 e 31.')
    setStep((s) => s + 1)
  }

  const finish = async () => {
    setBusy(true)
    setErr('')
    try {
      const createdAccs = await create<Account>('accounts', accs.filter((a) => a.name.trim()).map((a) => ({ name: a.name.trim(), kind: a.kind, opening_balance: parseMoney(a.balance) || 0 })))
      const main = createdAccs.find((a) => a.kind !== 'investimento') ?? createdAccs[0]
      const cardRows = cards.filter((c) => c.name.trim())
      if (cardRows.length) await create<Card>('cards', cardRows.map((c) => ({ name: c.name.trim(), limit_amount: parseMoney(c.limit) || 0, closing_day: +c.closing, due_day: +c.due, pay_account_id: main?.id ?? null })))
      if (goal === 'reserva' && reserveSuggestion > 0) await create('goals', [{ name: 'Reserva de emergência', icon: '🛟', target: reserveSuggestion, is_emergency: true }])
      if (goal === 'outro' && goalName.trim() && parseMoney(goalTarget) > 0) await create('goals', [{ name: goalName.trim(), icon: '🎯', target: parseMoney(goalTarget) }])
      if (incomeType === 'fixa' && autoSalary && inc > 0 && main) {
        const t = today(), { y, m, d } = parts(t)
        const day = Math.min(Math.max(1, +payDay || 5), 28)
        const first = d < day ? ymd(y, m, day) : addMonths(ymd(y, m, Math.min(day, daysIn(y, m))), 1)
        const salary = data.categories.find((c) => c.name === 'Salário' && !c.parent_id)
        await addTx({ type: 'receita', description: 'Salário', amount: inc, date: first, category_id: salary?.id ?? null, account_id: main.id, card_id: null, payment_method: 'transferencia', status: 'previsto', installments: 1, recurrence: 'mensal' })
      }
      await saveProfile({ display_name: name.trim() || null, income_type: incomeType, monthly_income: inc, onboarded: true })
      toast.success('Tudo pronto! Bem-vindo ao FINORA.')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const steps = ['Você', 'Contas', 'Cartões', 'Objetivo']
  return (
    <div className="flex min-h-dvh items-start justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10 safe-top">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center gap-3"><Mark /><span className="font-semibold tracking-[0.12em]">FINORA</span></div>
        <ol className="mb-6 flex gap-2" aria-label="Etapas">
          {steps.map((s, i) => (
            <li key={s} className="flex-1">
              <div className={`h-1 rounded-full ${i <= step ? 'bg-primary' : 'bg-muted'}`} />
              <span className={`mt-1.5 block text-xs ${i === step ? 'font-medium' : 'text-muted-foreground'}`}>{s}</span>
            </li>
          ))}
        </ol>
        <div className="rounded-2xl border bg-card p-6 shadow-sm animate-in fade-in-0 slide-in-from-right-2" key={step}>
          {step === 0 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Vamos começar por você</h1><p className="text-sm text-muted-foreground">Leva menos de 2 minutos. Dá para mudar tudo depois.</p></div>
              <Field label="Seu nome"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
              <Field label="Sua renda é"><Seg value={incomeType} onChange={setIncomeType} className="w-full [&>button]:flex-1" options={[{ value: 'fixa', label: 'Fixa (salário)' }, { value: 'variavel', label: 'Variável' }]} /></Field>
              <Field label={incomeType === 'fixa' ? 'Renda mensal líquida (R$)' : 'Média que entra por mês (R$)'} hint="Usada para metas, margem de segurança e o método 50/30/20.">
                <Input inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="0,00" className="tnum" />
              </Field>
              {incomeType === 'fixa' && (
                <div className="grid grid-cols-[110px_1fr] items-end gap-3">
                  <Field label="Dia que recebe"><Input type="number" min={1} max={28} value={payDay} onChange={(e) => setPayDay(e.target.value)} /></Field>
                  <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={autoSalary} onChange={(e) => setAutoSalary(e.target.checked)} /> Prever o salário todo mês</label>
                </div>
              )}
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Onde está o seu dinheiro?</h1><p className="text-sm text-muted-foreground">Contas, carteiras digitais, dinheiro físico e investimentos. Informe o saldo de hoje.</p></div>
              {accs.map((a, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr] gap-2 rounded-xl border p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
                  <Input value={a.name} onChange={(e) => setAccs(accs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Nome (ex.: Nubank)" aria-label="Nome da conta" className="col-span-2 sm:col-span-1" />
                  <NSelect value={a.kind} onChange={(e) => setAccs(accs.map((x, j) => (j === i ? { ...x, kind: e.target.value as AccountKind } : x)))} aria-label="Tipo">
                    {(Object.keys(ACCOUNT_KIND_LABEL) as AccountKind[]).map((k) => <option key={k} value={k}>{ACCOUNT_KIND_LABEL[k]}</option>)}
                  </NSelect>
                  <Input inputMode="decimal" value={a.balance} onChange={(e) => setAccs(accs.map((x, j) => (j === i ? { ...x, balance: e.target.value } : x)))} placeholder="Saldo R$" aria-label="Saldo atual" className="tnum" />
                  {accs.length > 1 && <Button variant="ghost" size="icon" onClick={() => setAccs(accs.filter((_, j) => j !== i))} aria-label="Remover"><Trash2 /></Button>}
                </div>
              ))}
              <Button variant="outline" onClick={() => setAccs([...accs, { name: '', kind: 'corrente', balance: '' }])}><Plus /> Adicionar conta</Button>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Cartões de crédito</h1><p className="text-sm text-muted-foreground">Opcional. Com fechamento e vencimento, eu monto suas faturas automaticamente.</p></div>
              {cards.map((c, i) => (
                <div key={i} className="grid grid-cols-3 gap-2 rounded-xl border p-3">
                  <Input value={c.name} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Nome do cartão" className="col-span-3" aria-label="Nome do cartão" />
                  <Field label="Limite"><Input inputMode="decimal" value={c.limit} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, limit: e.target.value } : x)))} className="tnum" /></Field>
                  <Field label="Fecha dia"><Input type="number" min={1} max={31} value={c.closing} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, closing: e.target.value } : x)))} /></Field>
                  <Field label="Vence dia"><Input type="number" min={1} max={31} value={c.due} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)))} /></Field>
                </div>
              ))}
              <Button variant="outline" onClick={() => setCards([...cards, { name: '', limit: '', closing: '3', due: '10' }])}><Plus /> Adicionar cartão</Button>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-4">
              <div><h1 className="text-xl font-semibold">Qual é o seu primeiro objetivo?</h1><p className="text-sm text-muted-foreground">Metas ajudam o FINORA a separar dinheiro antes de você gastar.</p></div>
              <Seg value={goal} onChange={setGoal} className="w-full [&>button]:flex-1" options={[{ value: 'reserva', label: 'Reserva' }, { value: 'outro', label: 'Outro' }, { value: 'nenhum', label: 'Depois' }]} />
              {goal === 'reserva' && <p className="rounded-xl bg-accent p-4 text-sm text-accent-foreground">Reserva de emergência de <b>{brl(reserveSuggestion)}</b>: cerca de 6 meses de gastos essenciais, estimados em metade da sua renda. Você ajusta depois em Metas.</p>}
              {goal === 'outro' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Objetivo"><Input value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="Ex.: Viagem" /></Field>
                  <Field label="Valor (R$)"><Input inputMode="decimal" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} className="tnum" /></Field>
                </div>
              )}
            </div>
          )}
          {err && <p className="mt-4 text-sm text-negative" role="alert">{err}</p>}
          <div className="mt-6 flex justify-between">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ArrowLeft /> Voltar</Button>
            {step < 3 ? <Button onClick={next}>{step === 2 && !cards.length ? 'Pular' : 'Continuar'} <ArrowRight /></Button>
              : <Button onClick={finish} disabled={busy}><Check /> Concluir</Button>}
          </div>
        </div>
      </div>
    </div>
  )
}
