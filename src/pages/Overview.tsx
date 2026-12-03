import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, CircleAlert, CircleCheck, Gauge, Info, Landmark, PiggyBank, Plus, Sparkles, Upload, Wallet } from 'lucide-react'
import { useData } from '@/lib/store'
import { balances, cardSummary, catIndex, catLabel, monthMetrics, monthSeries, safeToSpend, upcoming } from '@/lib/finance'
import { toPay, todayInsights } from '@/lib/insights'
import { fmtMonth, monthStart, relDay, sum, today, weekday, fmtDayMonth, plural } from '@/lib/format'
import { EmptyState, Flow, Money, Panel } from '@/components/bits'
import { IncomeExpenseChart } from '@/components/charts'
import { Button, buttonVariants } from '@/components/ui/button'
import { useTxDialog } from '@/components/TxDialog'
import { useActions } from '@/components/actions'
import { risks } from '@/lib/risk'
import { STATUS } from '@/pages/Prevention'
import { RemindersBanner } from '@/components/RemindersBanner'
import { cn } from '@/lib/utils'

function Tile({ q, children, sub, to, icon: Icon, tone }: { q: string; children: ReactNode; sub?: ReactNode; to?: string; icon: typeof Wallet; tone?: 'primary' }) {
  const body = (
    <>
      <p className={cn('flex items-start gap-1.5 text-sm leading-snug text-muted-foreground', tone === 'primary' && 'text-accent-foreground')}><Icon className="mt-0.5 size-4 shrink-0" /> {q}</p>
      <div className="mt-1.5 text-[clamp(1rem,4.9vw,1.75rem)] font-semibold tracking-tight">{children}</div>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </>
  )
  const cls = cn('block rounded-2xl border bg-card p-3.5 sm:p-5', tone === 'primary' && 'border-primary/30 bg-gradient-to-br from-accent to-card', to && 'transition hover:shadow-md')
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>
}

const TONE = { alerta: { icon: CircleAlert, cls: 'text-negative' }, atencao: { icon: CircleAlert, cls: 'text-warning-ink' }, info: { icon: Info, cls: 'text-primary' }, bom: { icon: CircleCheck, cls: 'text-positive' } }

export function Overview() {
  const { data, hidden } = useData()
  const { openQuick, openTx } = useTxDialog()
  const { payInvoice, markPaid } = useActions()
  const t = today()
  const calc = useMemo(() => {
    const ms = monthStart(t)
    return {
      mm: monthMetrics(data, t), s: safeToSpend(data, t), b: balances(data, '9999-12-31', t), series: monthSeries(data, 6, t),
      up: upcoming(data, 30, t).filter((u) => u.kind !== 'receber').slice(0, 5), insights: todayInsights(data, t), pay: toPay(data, t), risk: risks(data, t),
      saved: sum(data.allocations.filter((a) => a.date >= ms && a.date <= t).map((a) => a.amount)),
    }
  }, [data, t])
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const { mm, s, b } = calc
  const S = STATUS[calc.risk.status]
  const firstName = data.profile.display_name?.split(' ')[0]
  const accounts = data.accounts.filter((a) => !a.archived)
  const nAcc = accounts.filter((a) => a.kind !== 'investimento').length
  const cards = data.cards.filter((c) => !c.archived)
  const last = [...data.transactions].filter((x) => x.status === 'pago' && x.date <= t).sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? ''))).slice(0, 5)
  const leftover = mm.income - mm.expensesPaid

  if (!data.transactions.length && !data.accounts.length) {
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">Olá{firstName ? `, ${firstName}` : ''}!</h1>
        <EmptyState icon={Wallet} title="Comece cadastrando onde está o seu dinheiro" text="Com suas contas e algumas movimentações, o FINORA calcula tudo sozinho." action={<Link to="/contas" className={buttonVariants({ size: 'lg' })}>Cadastrar conta</Link>} />
      </>
    )
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Olá{firstName ? `, ${firstName}` : ''}!</h1>
          <p className="mt-1 text-sm text-muted-foreground">{fmtMonth(t)} · {weekday(t)}, {fmtDayMonth(t)}</p>
        </div>
        <Button size="lg" onClick={openQuick} className="hidden md:inline-flex"><Plus /> Adicionar movimentação</Button>
      </div>
      <RemindersBanner />
      <Link to="/prevencao" className={cn('mb-3 flex items-center gap-3 rounded-2xl border-2 bg-card p-4', S.cls)}>
        <S.icon className={cn('size-7 shrink-0', S.ink)} />
        <span className="min-w-0 flex-1"><b className={cn('block', S.ink)}>{S.title}</b><span className={cn('block text-sm text-muted-foreground', hidden && 'money-hidden')}>{calc.risk.list[0]?.title ?? S.text}{calc.risk.list.length > 1 ? ` · e mais ${calc.risk.list.length - 1}` : ''}</span></span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile q="Quanto dinheiro eu tenho?" icon={Wallet} to="/contas" sub={`em ${nAcc} ${plural(nAcc, 'conta', 'contas')}`}><Money value={b.available} tone={b.available < 0 ? 'neg' : undefined} /></Tile>
        <Tile q="Quanto posso gastar?" icon={Gauge} to="/gastar" tone="primary" sub={s.free > 0 ? <>até o fim do mês · cerca de <Money value={s.perDay} /> por dia</> : <span className="text-negative">sem folga este mês</span>}><Money value={s.perMonth} /></Tile>
        <Tile q="Quanto falta pagar?" icon={CalendarClock} to="/calendario" sub={`próximos 30 dias · ${calc.pay.count} ${plural(calc.pay.count, 'conta ou fatura', 'contas e faturas')}`}><Money value={calc.pay.total} /></Tile>
        <Tile q="Entrou neste mês" icon={ArrowDownLeft} to="/extrato" sub={mm.incomePending ? <>e mais <Money value={mm.incomePending} /> para receber</> : 'dinheiro que entrou'}><Flow value={mm.income} dir="in" /></Tile>
        <Tile q="Saiu neste mês" icon={ArrowUpRight} to="/extrato" sub="inclui compras no cartão"><Flow value={mm.expensesPaid} dir="out" /></Tile>
        <Tile q="Quanto consegui guardar?" icon={PiggyBank} to="/metas" sub={calc.saved > 0 ? <>separado para metas: <Money value={calc.saved} /></> : leftover >= 0 ? 'o que sobrou do que entrou' : <span className="text-negative">saiu mais do que entrou</span>}>
          <Money value={Math.max(leftover, calc.saved, 0)} />
        </Tile>
      </div>

      <Panel className="mt-4" title={<span className="flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> O que preciso saber hoje?</span>}>
        {hidden ? <p className="text-sm text-muted-foreground">Oculto junto com os valores. Toque no olho, no topo, para mostrar.</p> : (
          <ul className="grid gap-2.5">
            {calc.insights.map((i, k) => {
              const T = TONE[i.tone]
              const line = <><T.icon className={cn('mt-0.5 size-4 shrink-0', T.cls)} /><span className="flex-1">{i.text}</span>{i.to && <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}</>
              return <li key={k}>{i.to ? <Link to={i.to} className="flex gap-2.5 rounded-lg text-[15px] leading-snug hover:text-primary">{line}</Link> : <div className="flex gap-2.5 text-[15px] leading-snug">{line}</div>}</li>
            })}
          </ul>
        )}
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Próximos pagamentos" action={<Link to="/calendario" className="text-xs text-primary hover:underline">Ver todos</Link>}>
          {calc.up.length ? (
            <ul className="divide-y">
              {calc.up.map((u, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="w-12 shrink-0 text-center"><p className="text-xs text-muted-foreground">{weekday(u.date)}</p><p className="font-medium">{fmtDayMonth(u.date)}</p></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{u.label}</p>
                    <p className={cn('text-xs', u.status === 'vencida' ? 'text-negative' : 'text-muted-foreground')}>{u.status === 'vencida' ? 'atrasada' : u.status === 'previsto' ? `previsto · ${relDay(u.date)}` : relDay(u.date)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <Flow value={u.amount} dir="out" className="text-sm font-medium" />
                    {u.tx && <Button size="sm" variant="outline" onClick={() => markPaid(u.tx!)}>Paguei</Button>}
                    {u.invoice && <Button size="sm" variant="outline" onClick={() => payInvoice(u.invoice!)}>Pagar</Button>}
                    {u.debt && <Link to="/dividas" className={buttonVariants({ size: 'sm', variant: 'outline' })}>Pagar</Link>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nada para pagar nos próximos 30 dias. 🎉</p>}
        </Panel>

        <Panel title="Últimas movimentações" action={<Link to="/extrato" className="text-xs text-primary hover:underline">Abrir meu extrato</Link>}>
          {last.length ? (
            <ul className="divide-y">
              {last.map((x) => (
                <li key={x.id}>
                  <button onClick={() => openTx({ id: x.id })} className="flex w-full items-center gap-3 py-2.5 text-left text-sm hover:bg-muted/30">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{x.description}</p>
                      <p className="truncate text-xs text-muted-foreground">{relDay(x.date)}{x.time ? ` · ${x.time.slice(0, 5)}` : ''} · {x.type === 'transferencia' ? 'Transferência' : x.type === 'pagamento_fatura' ? 'Pagamento de fatura' : catLabel(x.category_id, idx)}</p>
                    </div>
                    <Flow value={x.amount} dir={x.type === 'receita' ? 'in' : x.type === 'despesa' ? 'out' : 'neutral'} className="text-sm font-semibold" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Ainda não há movimentações.</p>}
        </Panel>

        <Panel title={<span className="flex items-center gap-1.5"><Landmark className="size-4" /> Minhas contas</span>} action={<Link to="/contas" className="text-xs text-primary hover:underline">Ver detalhes</Link>}>
          <ul className="divide-y text-sm">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2"><span className="truncate">{a.name}{a.kind === 'investimento' && <span className="text-xs text-muted-foreground"> · investimentos</span>}</span><Money value={b.byAccount.get(a.id) ?? 0} tone={(b.byAccount.get(a.id) ?? 0) < 0 ? 'neg' : undefined} className="font-medium" /></li>
            ))}
            {cards.map((c) => {
              const cs = cardSummary(c, data.transactions, t)
              return <li key={c.id} className="flex items-center justify-between gap-3 py-2"><span className="truncate">{c.name} <span className="text-xs text-muted-foreground">· fatura atual</span></span><Money value={cs.current?.remaining ?? 0} className="font-medium" /></li>
            })}
          </ul>
        </Panel>

        <Panel title="Entradas e saídas" action={<span className="flex gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-1)]" />Entrou</span><span className="flex items-center gap-1"><i className="size-2 rounded-sm bg-[var(--chart-2)]" />Saiu</span></span>}>
          <IncomeExpenseChart data={calc.series} />
        </Panel>
      </div>

      {data.transactions.length < 5 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed p-4 text-sm">
          <Upload className="size-4 text-muted-foreground" /> Tem extrato do banco? Importe e deixe o FINORA organizar.
          <Link to="/extrato?importar=1" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ml-auto')}>Importar extrato</Link>
        </div>
      )}
    </>
  )
}
