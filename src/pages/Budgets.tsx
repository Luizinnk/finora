import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { averages, budgetRows, monthMetrics } from '@/lib/finance'
import { addMonths, brl, cap, fmtMonth, monthStart, parseMoney, pct, today } from '@/lib/format'
import { Bar, CatIcon, Money, PageHeader, Panel } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KIND_LABEL } from '@/lib/types'

const PRESETS = [[50, 30, 20], [60, 25, 15], [70, 20, 10]]

export function Budgets() {
  const { data, create, update, saveProfile } = useData()
  const [month, setMonth] = useState(monthStart(today()))
  const rows = useMemo(() => budgetRows(data, month), [data, month])
  const mm = useMemo(() => monthMetrics(data, month), [data, month])
  const avg = useMemo(() => averages(data, 3, month), [data, month])
  const split = data.profile.budget_split
  const [custom, setCustom] = useState(split)
  const income = mm.income + mm.incomePending || avg.income || data.profile.monthly_income
  const lowest = avg.list.length ? Math.min(...avg.list.map((m) => m.income + m.incomePending)) : 0
  const groups = [
    { key: 'essencial', label: 'Essenciais', target: split.essencial, actual: mm.essential },
    { key: 'estilo', label: 'Estilo de vida', target: split.estilo, actual: mm.lifestyle },
    { key: 'poupanca', label: 'Guardar e investir', target: split.poupanca, actual: Math.max(0, income - mm.consumption) },
  ] as const

  const setBudget = async (categoryId: string, value: number) => {
    const existing = data.budgets.find((b) => b.category_id === categoryId && !b.month)
    try {
      if (existing) await update('budgets', existing.id, { amount: value })
      else await create('budgets', [{ category_id: categoryId, amount: value, month: null }])
    } catch (e) { fail(e) }
  }
  const applySuggested = async () => {
    const list = rows.filter((r) => r.suggested > 0)
    if (!list.length) return toast.info('Preciso de pelo menos um mês fechado para sugerir.')
    for (const r of list) await setBudget(r.cat.id, r.suggested)
    toast.success(`${list.length} orçamentos sugeridos aplicados.`)
  }
  const saveSplit = async (s: typeof split) => {
    if (s.essencial + s.estilo + s.poupanca !== 100) return toast.error('Os percentuais precisam somar 100%.')
    try { await saveProfile({ budget_split: s }); toast.success('Distribuição salva.') } catch (e) { fail(e) }
  }

  return (
    <>
      <PageHeader title="Orçamentos" subtitle="Limites por categoria e distribuição da renda." actions={
        <div className="flex items-center rounded-lg border">
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{cap(fmtMonth(month))}</span>
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>} />

      <Panel title="Distribuição da renda" className="mb-4">
        <div className="grid gap-4 md:grid-cols-3">
          {groups.map((g) => {
            const target = (income * g.target) / 100
            const ratio = target ? g.actual / target : 0
            const over = g.key === 'poupanca' ? ratio < 1 : ratio > 1
            return (
              <div key={g.key}>
                <div className="flex justify-between text-sm"><span className="font-medium">{g.label}</span><span className="text-muted-foreground">{g.target}%</span></div>
                <Money value={g.actual} className="text-lg font-semibold" />
                <p className="text-xs text-muted-foreground">{g.key === 'poupanca' ? 'meta' : 'limite'}: <Money value={target} /> · {income ? pct(g.actual / income) : '–'} da renda</p>
                <Bar value={Math.min(1, ratio)} tone={over ? (g.key === 'poupanca' ? 'warn' : 'bad') : 'primary'} className="mt-2" />
              </div>
            )
          })}
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-2 border-t pt-4">
          {PRESETS.map(([a, b, c]) => <Button key={a} size="sm" variant={split.essencial === a && split.estilo === b ? 'default' : 'outline'} onClick={() => { setCustom({ essencial: a, estilo: b, poupanca: c }); saveSplit({ essencial: a, estilo: b, poupanca: c }) }}>{a}/{b}/{c}</Button>)}
          <span className="mx-1 text-xs text-muted-foreground">ou personalize:</span>
          {(['essencial', 'estilo', 'poupanca'] as const).map((k) => (
            <label key={k} className="flex items-center gap-1 text-xs">
              <Input type="number" min={0} max={100} value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: +e.target.value })} className="h-8 w-16" aria-label={`Percentual ${k}`} />%
            </label>
          ))}
          <Button size="sm" variant="outline" onClick={() => saveSplit(custom)}>Salvar</Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Renda considerada: {brl(income)}. {data.profile.income_type === 'variavel' && lowest > 0 ? `Como sua renda é variável, vale planejar pelo mês mais fraco dos últimos 3 (${brl(lowest)}).` : 'O tipo de cada categoria (essencial ou estilo de vida) define em qual grupo ela entra.'}
        </p>
      </Panel>

      <Panel title="Por categoria" action={<Button size="sm" variant="outline" onClick={applySuggested}><Sparkles /> Aplicar sugeridos</Button>}>
        <div className="grid grid-cols-[1fr_auto] gap-x-4 text-xs text-muted-foreground sm:grid-cols-[1.4fr_1fr_120px_110px]">
          <span>Categoria</span><span className="hidden sm:block">Gasto / limite</span><span className="hidden text-right sm:block">Média 3 meses</span><span className="text-right">Limite (R$)</span>
        </div>
        <ul className="mt-2 divide-y">
          {rows.map((r) => (
            <li key={r.cat.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[1.4fr_1fr_120px_110px]">
              <span className="flex items-center gap-2 text-sm"><CatIcon icon={r.cat.icon} className="text-muted-foreground" />{r.cat.name}<span className="hidden text-xs text-muted-foreground md:inline">· {KIND_LABEL[r.cat.kind]}</span></span>
              <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                <div className="flex justify-between text-xs"><Money value={r.spent} />{r.budget > 0 && <span className={r.pct > 1 ? 'text-negative' : r.pct >= 0.8 ? 'text-warning-ink' : 'text-muted-foreground'}>{pct(r.pct)}{r.pct >= 0.8 && r.pct <= 1 ? ' · atenção' : r.pct > 1 ? ' · estourou' : ''}</span>}</div>
                {r.budget > 0 && <Bar value={Math.min(1, r.pct)} tone={r.pct > 1 ? 'bad' : r.pct >= 0.8 ? 'warn' : 'primary'} className="mt-1" />}
              </div>
              <span className="hidden text-right text-xs text-muted-foreground sm:block"><Money value={r.avg} />{r.suggested > 0 && r.suggested !== r.budget && <><br />sugerido {brl(r.suggested)}</>}</span>
              <Input key={`${r.cat.id}:${r.budget}`} defaultValue={r.budget ? String(r.budget).replace('.', ',') : ''} placeholder="—" inputMode="decimal" className="tnum h-8 text-right" aria-label={`Limite de ${r.cat.name}`}
                onBlur={(e) => { const v = parseMoney(e.target.value || '0'); if (!Number.isNaN(v) && v !== r.budget) setBudget(r.cat.id, Math.max(0, v)) }} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Os limites valem para todos os meses. Você recebe um alerta ao chegar a 80% de uma categoria.</p>
      </Panel>
    </>
  )
}
