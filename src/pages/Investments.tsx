import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Info, TrendingUp } from 'lucide-react'
import { useData } from '@/lib/store'
import { balances, catIndex, goalProgress, kindOf } from '@/lib/finance'
import { addMonths, brl, monthEnd, monthStart, parseMoney, round2, today } from '@/lib/format'
import { EmptyState, Field, Money, PageHeader, Panel } from '@/components/bits'
import { CategoryDonut } from '@/components/charts'
import { Input } from '@/components/ui/input'
import { buttonVariants } from '@/components/ui/button'
import { IncomeExpenseChart } from '@/components/charts'

function simulate(initial: number, monthly: number, ratePct: number, years: number) {
  const r = Math.pow(1 + ratePct / 100, 1 / 12) - 1
  let v = initial
  for (let i = 0; i < years * 12; i++) v = v * (1 + r) + monthly
  return round2(v)
}

export function Investments() {
  const { data } = useData()
  const t = today()
  const b = useMemo(() => balances(data), [data])
  const invAccounts = data.accounts.filter((a) => a.kind === 'investimento' && !a.archived)
  const idx = catIndex(data.categories)
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const m = monthStart(addMonths(t, -11 + i)), e = monthEnd(m)
    const aportes = data.transactions.filter((x) => x.date >= m && x.date <= e && x.status === 'pago' && (
      (x.type === 'transferencia' && invAccounts.some((a) => a.id === x.to_account_id)) || (x.type === 'despesa' && kindOf(x, idx) === 'investimento'))).reduce((s, x) => s + x.amount, 0)
    const resgates = data.transactions.filter((x) => x.date >= m && x.date <= e && x.status === 'pago' && x.type === 'transferencia' && invAccounts.some((a) => a.id === x.account_id)).reduce((s, x) => s + x.amount, 0)
    return { label: m, income: round2(aportes), incomePending: 0, expenses: round2(resgates) }
  }), [data, t]) // eslint-disable-line react-hooks/exhaustive-deps
  const rendimentos = data.transactions.filter((x) => x.type === 'receita' && x.status === 'pago' && x.date >= addMonths(t, -12) && (invAccounts.some((a) => a.id === x.account_id) || idx.root(x.category_id)?.name === 'Rendimentos')).reduce((s, x) => s + x.amount, 0)
  const emergency = data.goals.find((g) => g.is_emergency)
  const [ini, setIni] = useState(String(Math.round(b.invested)))
  const [mon, setMon] = useState(String(Math.round(months.slice(-3).reduce((s, m) => s + m.income, 0) / 3) || 500))
  const [rate, setRate] = useState('10')
  const [years, setYears] = useState('10')
  const I = parseMoney(ini) || 0, M = parseMoney(mon) || 0, R = parseMoney(rate) || 0, Y = Math.max(1, Math.min(50, +years || 1))
  const scen = [['Conservador', R - 2], ['Base', R], ['Otimista', R + 2]] as const

  return (
    <>
      <PageHeader title="Investimentos e patrimônio" subtitle="Acompanhamento a partir das suas contas de investimento." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Total investido</p><Money value={b.invested} className="text-xl font-semibold" /></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Tudo o que você tem</p><Money value={b.netWorth} className="text-xl font-semibold" /></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Aportes (12 meses)</p><Money value={months.reduce((s, m) => s + m.income, 0)} className="text-xl font-semibold" /></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Rendimentos registrados (12 meses)</p><Money value={rendimentos} className="text-xl font-semibold" /></div>
      </div>
      {!invAccounts.length ? <EmptyState icon={TrendingUp} title="Nenhuma conta de investimento" text="Cadastre suas aplicações (renda fixa, ações, fundos, previdência) como contas do tipo “Investimentos” e registre os aportes como transferências." action={<Link to="/contas" className={buttonVariants()}>Cadastrar conta</Link>} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Distribuição"><CategoryDonut data={invAccounts.map((a) => ({ name: a.name, value: Math.max(0, b.byAccount.get(a.id) ?? 0) })).filter((x) => x.value > 0)} /></Panel>
          <Panel title="Aportes e resgates por mês" action={<span className="flex gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-1)]" />Aportes</span><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-2)]" />Resgates</span></span>}><IncomeExpenseChart data={months} /></Panel>
        </div>
      )}
      {emergency && <p className="mt-4 text-sm text-muted-foreground">Reserva de emergência: <Money value={goalProgress(emergency, data.allocations).saved} className="font-medium text-foreground" /> de <Money value={emergency.target} /> (em <Link to="/metas" className="text-primary hover:underline">Metas</Link>).</p>}

      <Panel title="Simulador de juros compostos" className="mt-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Valor inicial (R$)"><Input inputMode="decimal" value={ini} onChange={(e) => setIni(e.target.value)} className="tnum" /></Field>
          <Field label="Aporte mensal (R$)"><Input inputMode="decimal" value={mon} onChange={(e) => setMon(e.target.value)} className="tnum" /></Field>
          <Field label="Rentabilidade ao ano (%)"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="tnum" /></Field>
          <Field label="Prazo (anos)"><Input type="number" min={1} max={50} value={years} onChange={(e) => setYears(e.target.value)} /></Field>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {scen.map(([label, r]) => {
            const v = simulate(I, M, r, Y), invested = I + M * 12 * Y
            return (
              <div key={label} className={`rounded-xl border p-4 ${label === 'Base' ? 'border-primary/40 bg-accent/50' : ''}`}>
                <p className="text-xs text-muted-foreground">{label} · {r.toLocaleString('pt-BR')}% a.a.</p>
                <p className="tnum text-xl font-semibold">{brl(v)}</p>
                <p className="text-xs text-muted-foreground">investido {brl(invested)} · juros {brl(v - invested)}</p>
              </div>
            )
          })}
        </div>
        <p className="mt-3 flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />Simulação, não resultado real: considera taxa constante, sem impostos nem inflação. Cotações e rentabilidade em tempo real dependem de uma fonte de dados confiável integrada, que ainda não está ativa. Não é recomendação de investimento.</p>
      </Panel>
    </>
  )
}
