import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, Gauge, Plus, Sparkles, Upload, Wallet } from 'lucide-react'
import { useData } from '@/lib/store'
import { balances, cardSummary, catIndex, monthMetrics, monthSeries, netWorthSeries, projection, safeToSpend, upcoming } from '@/lib/finance'
import { monthSummary } from '@/lib/assistant'
import { addMonths, fmtMonth, pct, relDay, today, weekday, fmtDayMonth } from '@/lib/format'
import { EmptyState, Money, PageHeader, Panel } from '@/components/bits'
import { CategoryDonut, IncomeExpenseChart, NetWorthChart } from '@/components/charts'
import { HealthCard } from '@/components/Health'
import { Button, buttonVariants } from '@/components/ui/button'
import { useTxDialog } from '@/components/TxDialog'
import { useActions } from '@/components/actions'
import { cn } from '@/lib/utils'
import { RemindersBanner } from '@/components/RemindersBanner'

function Delta({ now, prev, inverse }: { now: number; prev: number; inverse?: boolean }) {
  if (!prev) return null
  const d = (now - prev) / prev
  if (Math.abs(d) < 0.01) return <span className="text-muted-foreground">igual ao mês passado</span>
  const good = inverse ? d < 0 : d > 0
  return <span className={good ? 'text-positive' : 'text-negative'}>{d > 0 ? '▲' : '▼'} {pct(Math.abs(d))} vs mês passado</span>
}

export function Overview() {
  const { data, hidden } = useData()
  const { openQuick } = useTxDialog()
  const { payInvoice, markPaid } = useActions()
  const t = today()
  const calc = useMemo(() => {
    const idx = catIndex(data.categories)
    const mm = monthMetrics(data, t)
    const prev = monthMetrics(data, addMonths(t, -1))
    const cats = [...mm.byCategory.entries()].map(([id, value]) => ({ name: idx.byId.get(id)?.name ?? 'Sem categoria', value })).sort((a, b) => b.value - a.value)
    const donut = cats.length > 8 ? [...cats.slice(0, 7), { name: 'Outras', value: cats.slice(7).reduce((a, b) => a + b.value, 0) }] : cats
    return {
      mm, prev, donut, b: balances(data), s: safeToSpend(data, t), p: projection(data, t),
      series: monthSeries(data, 6, t), nw: netWorthSeries(data, 12, t), up: upcoming(data, 30, t).slice(0, 7), summary: monthSummary(data, t),
    }
  }, [data, t])
  const { mm, prev, b, s, p } = calc
  const pendingInvoices = data.cards.filter((c) => !c.archived).reduce((a, c) => {
    const cs = cardSummary(c, data.transactions, t)
    return a + cs.toPay.reduce((x, i) => x + i.remaining, 0) + (cs.current?.remaining ?? 0)
  }, 0)

  if (!data.transactions.length && !data.accounts.length) {
    return (
      <>
        <PageHeader title="Visão geral" />
        <EmptyState icon={Wallet} title="Comece cadastrando uma conta" text="Com suas contas e algumas movimentações, o FINORA calcula tudo sozinho." action={<Link to="/contas" className={buttonVariants()}>Cadastrar conta</Link>} />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Visão geral" subtitle={fmtMonth(t)} actions={<Button onClick={openQuick}><Plus /> Registrar</Button>} />
      <RemindersBanner />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Saldo disponível</p>
          <Money value={b.available} className="mt-1 block text-3xl font-semibold tracking-tight" />
          <p className="mt-2 text-xs text-muted-foreground">{(() => { const n = data.accounts.filter((a) => !a.archived && a.kind !== 'investimento').length; return `${n} ${n === 1 ? 'conta' : 'contas'}` })()} · reservado para metas <Money value={b.reserved} /></p>
        </div>
        <Link to="/gastar" className="group rounded-2xl border border-primary/25 bg-gradient-to-br from-accent to-card p-5 transition hover:shadow-md">
          <p className="flex items-center gap-1.5 text-xs font-medium text-accent-foreground"><Gauge className="size-3.5" /> Pode gastar hoje com segurança</p>
          <Money value={s.perDay} className="mt-1 block text-3xl font-semibold tracking-tight" />
          <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
            {s.free > 0 ? <>Semana <Money value={s.perWeek} /> · até o fim do mês <Money value={s.perMonth} /></> : <span className="text-negative">Sem folga até o fim do mês</span>}
            <ArrowRight className="ml-auto size-3.5 transition group-hover:translate-x-0.5" />
          </p>
        </Link>
        <HealthCard data={data} />
      </div>

      <Panel className="mt-4" title="Este mês">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Receitas</dt><dd><Money value={mm.income + mm.incomePending} className="text-lg font-semibold" /></dd><dd className="text-xs">{mm.incomePending ? <span className="text-muted-foreground">inclui <Money value={mm.incomePending} /> a receber</span> : <Delta now={mm.income} prev={prev.income + prev.incomePending} />}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Despesas</dt><dd><Money value={mm.expenses} className="text-lg font-semibold" /></dd><dd className="text-xs"><Delta now={mm.expenses} prev={prev.expenses} inverse /></dd></div>
          <div><dt className="text-xs text-muted-foreground">Comprometido até o fim do mês</dt><dd><Money value={s.committed} className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">contas a pagar + faturas</dd></div>
          <div><dt className="text-xs text-muted-foreground">Projeção no fim do mês</dt><dd><Money value={p.end} tone={p.end < 0 ? 'neg' : undefined} className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">{p.min.balance < 0 ? <span className="text-negative">fica negativo perto do dia {p.min.date.slice(8)}</span> : 'saldo previsto nas contas'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Patrimônio líquido</dt><dd><Money value={b.netWorth} className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">contas + investimentos − cartões</dd></div>
          <div><dt className="text-xs text-muted-foreground">Total investido</dt><dd><Money value={b.invested} className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">em contas de investimento</dd></div>
          <div><dt className="text-xs text-muted-foreground">Faturas pendentes</dt><dd><Money value={pendingInvoices} className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">fechadas e a atual, ainda não pagas</dd></div>
          <div><dt className="text-xs text-muted-foreground">Sobra do mês</dt><dd><Money value={mm.savings} tone="auto" className="text-lg font-semibold" /></dd><dd className="text-xs text-muted-foreground">{mm.income + mm.incomePending ? `${pct(mm.savings / (mm.income + mm.incomePending))} da renda` : 'sem receitas lançadas'}</dd></div>
        </dl>
      </Panel>

      <Panel className="mt-4" title={<span className="flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> Resumo inteligente</span>} action={<Link to="/assistente" className="text-xs text-primary hover:underline">Perguntar ao assistente</Link>}>
        {hidden ? <p className="text-sm text-muted-foreground">Resumo oculto junto com os valores. Toque no olho, no topo, para mostrar.</p>
          : <div className="space-y-1.5 text-sm leading-relaxed">{calc.summary.map((l, i) => <p key={i}>{l}</p>)}</div>}
        <p className="mt-3 text-xs text-muted-foreground">Gerado a partir das suas movimentações, sem IA externa.</p>
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Despesas por categoria" action={<span className="text-xs text-muted-foreground">{fmtMonth(t)}</span>}>
          {calc.donut.length ? <CategoryDonut data={calc.donut} /> : <p className="text-sm text-muted-foreground">Sem despesas neste mês.</p>}
        </Panel>
        <Panel title="Evolução do patrimônio" action={<span className="text-xs text-muted-foreground">12 meses</span>}>
          <NetWorthChart data={calc.nw} />
        </Panel>
        <Panel title="Receitas e despesas" action={<span className="flex gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-1)]" />Receitas</span><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-2)]" />Despesas</span></span>}>
          <IncomeExpenseChart data={calc.series} />
        </Panel>
        <Panel title={<span className="flex items-center gap-1.5"><CalendarClock className="size-4" /> Próximos vencimentos</span>} action={<Link to="/calendario" className="text-xs text-primary hover:underline">Calendário</Link>}>
          {calc.up.length ? (
            <ul className="divide-y">
              {calc.up.map((u, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="w-12 shrink-0 text-center"><p className="text-xs text-muted-foreground">{weekday(u.date)}</p><p className="font-medium">{fmtDayMonth(u.date)}</p></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{u.label}</p>
                    <p className={cn('text-xs', u.status === 'vencida' ? 'text-negative' : 'text-muted-foreground')}>{u.kind === 'receber' ? 'a receber' : u.status === 'vencida' ? 'vencida' : u.status === 'previsto' ? 'previsto' : relDay(u.date)}</p>
                  </div>
                  <Money value={u.kind === 'receber' ? u.amount : -u.amount} tone={u.kind === 'receber' ? 'pos' : undefined} className="text-sm font-medium" />
                  {u.tx && <Button size="xs" variant="outline" onClick={() => markPaid(u.tx!)}>{u.kind === 'receber' ? 'Recebi' : 'Paguei'}</Button>}
                  {u.invoice && <Button size="xs" variant="outline" onClick={() => payInvoice(u.invoice!)}>Pagar</Button>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nada vencendo nos próximos 30 dias. 🎉</p>}
        </Panel>
      </div>

      {data.transactions.length < 5 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed p-4 text-sm">
          <Upload className="size-4 text-muted-foreground" /> Tem extrato do banco? Importe e deixe o FINORA categorizar.
          <Link to="/movimentacoes?importar=1" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ml-auto')}>Importar extrato</Link>
        </div>
      )}
    </>
  )
}
