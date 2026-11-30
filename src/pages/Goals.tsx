import { useState } from 'react'
import { Minus, Pencil, Plus, Target } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { averages, balances, goalProgress } from '@/lib/finance'
import { brl, fmtDate, fmtMonth, parseMoney, pct, today } from '@/lib/format'
import type { Goal } from '@/lib/types'
import { Bar, EmptyState, Field, Money, PageHeader } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const TEMPLATES = [
  { icon: '🛟', name: 'Reserva de emergência', emergency: true }, { icon: '🚗', name: 'Comprar um carro' }, { icon: '💻', name: 'Comprar equipamentos' },
  { icon: '✈️', name: 'Viajar' }, { icon: '🏪', name: 'Abrir uma empresa' }, { icon: '🧾', name: 'Quitar dívidas' }, { icon: '🌴', name: 'Independência financeira', fi: true }, { icon: '🎯', name: 'Outro objetivo' },
]

function GoalDialog({ goal, onClose }: { goal: Partial<Goal> | null; onClose: () => void }) {
  const { data, create, update, remove } = useData()
  const avg = averages(data)
  const essential = avg.essential || data.profile.monthly_income * 0.5
  const [icon, setIcon] = useState(goal?.icon ?? '🎯')
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal?.target ? String(goal.target).replace('.', ',') : '')
  const [deadline, setDeadline] = useState(goal?.deadline?.slice(0, 7) ?? '')
  const [emergency, setEmergency] = useState(goal?.is_emergency ?? false)
  const [hint, setHint] = useState('')
  const pick = (t: (typeof TEMPLATES)[number]) => {
    setIcon(t.icon); setName(t.name === 'Outro objetivo' ? '' : t.name); setEmergency(!!t.emergency); setHint('')
    if (t.emergency && essential) { setTarget(String(Math.ceil((essential * data.profile.emergency_months) / 100) * 100)); setHint(`${data.profile.emergency_months} meses dos seus gastos essenciais (≈ ${brl(essential)}/mês).`) }
    if (t.fi && avg.consumption) { setTarget(String(Math.ceil((avg.consumption * 12 * 25) / 1000) * 1000)); setHint(`Estimativa: 25 vezes os seus gastos de um ano (${brl(avg.consumption * 12)}). É só uma referência de planejamento.`) }
  }
  const save = async () => {
    const v = parseMoney(target)
    if (!name.trim() || !(v > 0)) return toast.error('Informe o nome e o valor da meta.')
    const row = { name: name.trim(), icon, target: v, deadline: deadline ? `${deadline}-01` : null, is_emergency: emergency }
    try { if (goal?.id) await update('goals', goal.id, row); else await create('goals', [row]); toast.success('Meta salva.'); onClose() } catch (e) { fail(e) }
  }
  const del = async () => { if (confirm('Excluir esta meta? O dinheiro reservado volta a ficar disponível.')) { try { await remove('goals', [goal!.id!]); onClose() } catch (e) { fail(e) } } }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{goal?.id ? 'Editar meta' : 'Nova meta'}</DialogTitle></DialogHeader>
        {!goal?.id && <div className="flex flex-wrap gap-1.5">{TEMPLATES.map((t) => <button key={t.name} type="button" onClick={() => pick(t)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">{t.icon} {t.name}</button>)}</div>}
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <div className="grid grid-cols-[64px_1fr] gap-3">
            <Field label="Ícone"><Input value={icon} onChange={(e) => setIcon(e.target.value.slice(0, 4))} className="text-center text-lg" /></Field>
            <Field label="Objetivo"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor desejado (R$)" hint={hint || undefined}><Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className="tnum" /></Field>
            <Field label="Prazo (opcional)"><Input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={emergency} onChange={(e) => setEmergency(e.target.checked)} className="size-4 accent-[var(--primary)]" /> É a minha reserva de emergência</label>
          <div className="flex justify-between">{goal?.id ? <Button type="button" variant="ghost" className="text-negative" onClick={del}>Excluir</Button> : <span />}<Button type="submit">Salvar</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AllocDialog({ goal, sign, onClose }: { goal: Goal; sign: 1 | -1; onClose: () => void }) {
  const { data, create } = useData()
  const gp = goalProgress(goal, data.allocations)
  const free = balances(data).available - balances(data).reserved
  const [value, setValue] = useState(sign > 0 && gp.monthly ? String(gp.monthly).replace('.', ',') : '')
  const save = async () => {
    const v = parseMoney(value)
    if (!(v > 0)) return toast.error('Informe um valor.')
    if (sign < 0 && v > gp.saved + 0.001) return toast.error(`A meta tem ${brl(gp.saved)} reservados.`)
    try {
      await create('goal_allocations', [{ goal_id: goal.id, amount: sign * v, date: today() }])
      const left = gp.left - sign * v
      toast.success(sign > 0 ? (left <= 0 ? `🎉 Meta “${goal.name}” atingida!` : `${brl(v)} reservados. Faltam ${brl(left)}.`) : `${brl(v)} liberados da meta.`)
      onClose()
    } catch (e) { fail(e) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{sign > 0 ? 'Reservar para' : 'Liberar de'} {goal.icon} {goal.name}</DialogTitle>
          <DialogDescription>Reserva virtual: o dinheiro continua na sua conta, mas deixa de aparecer como disponível para gastar.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <Field label="Valor (R$)" hint={sign > 0 ? `Disponível sem reserva: ${brl(free)}${gp.monthly ? ` · sugerido no mês: ${brl(gp.monthly)}` : ''}` : `Reservado: ${brl(gp.saved)}`}>
            <Input inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} className="tnum text-lg" />
          </Field>
          <div className="flex justify-end"><Button type="submit">{sign > 0 ? 'Reservar' : 'Liberar'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function Goals() {
  const { data } = useData()
  const [edit, setEdit] = useState<Partial<Goal> | null>(null)
  const [alloc, setAlloc] = useState<{ goal: Goal; sign: 1 | -1 } | null>(null)
  const goals = data.goals.filter((g) => !g.archived)
  const b = balances(data)
  return (
    <>
      <PageHeader title="Metas" subtitle={<>Reservado no total: <Money value={b.reserved} className="font-medium text-foreground" /></>} actions={<Button onClick={() => setEdit({})}><Plus /> Nova meta</Button>} />
      {!goals.length ? <EmptyState icon={Target} title="Defina seu primeiro objetivo" text="Reserva de emergência, viagem, carro, empresa… O FINORA calcula quanto guardar por mês e acompanha o progresso." action={<Button onClick={() => setEdit({})}><Plus /> Criar meta</Button>} /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const gp = goalProgress(g, data.allocations)
            return (
              <div key={g.id} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-2xl">{g.icon ?? '🎯'}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{g.name}{g.is_emergency && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">reserva</span>}</p>
                    <p className="text-xs text-muted-foreground">{g.deadline ? `até ${fmtMonth(g.deadline).toLowerCase()}` : 'sem prazo'}</p>
                  </div>
                  <Button variant="ghost" size="icon-sm" onClick={() => setEdit(g)} aria-label="Editar meta"><Pencil /></Button>
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <span><Money value={gp.saved} className="text-2xl font-semibold" /> <span className="text-sm text-muted-foreground">de <Money value={g.target} /></span></span>
                  <span className="text-sm font-semibold text-primary">{pct(gp.pct)}</span>
                </div>
                <Bar value={gp.pct} className="mt-2 h-2" />
                <p className="mt-3 text-sm">
                  {gp.done ? '🎉 Meta atingida!' : gp.monthly != null ? <>Guarde <b><Money value={gp.monthly} /></b> por mês{gp.monthsLeft ? ` nos próximos ${gp.monthsLeft} meses` : ''}.</>
                    : gp.monthsLeft != null && gp.monthsLeft <= 0 ? <span className="text-negative">O prazo passou — ajuste a data.</span>
                      : gp.pace > 0 ? <>No seu ritmo (<Money value={gp.pace} />/mês), faltam uns {Math.ceil(gp.left / gp.pace)} meses.</> : 'Defina um prazo para eu sugerir quanto guardar por mês.'}
                </p>
                {g.deadline && !gp.done && <p className={`text-xs ${gp.onTrack ? 'text-positive' : 'text-warning-ink'}`}>{gp.onTrack ? 'No ritmo certo' : 'Um pouco atrasada em relação ao prazo'}</p>}
                <div className="mt-4 flex gap-2">
                  <Button size="sm" onClick={() => setAlloc({ goal: g, sign: 1 })}><Plus /> Reservar</Button>
                  {gp.saved > 0 && <Button size="sm" variant="outline" onClick={() => setAlloc({ goal: g, sign: -1 })}><Minus /> Liberar</Button>}
                </div>
                {data.allocations.filter((a) => a.goal_id === g.id).length > 0 && <p className="mt-3 text-xs text-muted-foreground">Última reserva: {fmtDate(data.allocations.filter((a) => a.goal_id === g.id).at(-1)!.date)}</p>}
              </div>
            )
          })}
        </div>
      )}
      {edit && <GoalDialog goal={edit} onClose={() => setEdit(null)} />}
      {alloc && <AllocDialog goal={alloc.goal} sign={alloc.sign} onClose={() => setAlloc(null)} />}
    </>
  )
}
