import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, Gauge, Gift, Landmark, Repeat, ShieldCheck, Target, TrendingUp, Wallet } from 'lucide-react'
import { useData } from '@/lib/store'
import { balances, budgetRows, detectRecurring, goalProgress, safeToSpend } from '@/lib/finance'
import { plannedList } from '@/lib/planned'
import { debtStatus } from '@/lib/debts'
import { toPay } from '@/lib/insights'
import { brl, plural, relDay, today } from '@/lib/format'
import { risks } from '@/lib/risk'
import { STATUS } from '@/pages/Prevention'
import { PageHeader } from '@/components/bits'

function Card({ to, icon: Icon, title, desc, status }: { to: string; icon: typeof Target; title: string; desc: string; status: ReactNode }) {
  return (
    <Link to={to} className="group flex flex-col rounded-2xl border bg-card p-5 transition hover:border-primary/40 hover:shadow-md">
      <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground"><Icon className="size-5" /></span>
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p>
      <p className="mt-3 flex items-center gap-1 text-sm font-medium">{status}<ArrowRight className="ml-auto size-4 text-muted-foreground transition group-hover:translate-x-0.5" /></p>
    </Link>
  )
}

export function Planning() {
  const { data, hidden } = useData()
  const t = today()
  const m = (v: number) => (hidden ? 'R$ ••••' : brl(v))
  const c = useMemo(() => {
    const s = safeToSpend(data, t)
    const risk = risks(data, t)
    const pay = toPay(data, t)
    const p = plannedList(data, t)
    const goals = data.goals.filter((g) => !g.archived).map((g) => goalProgress(g, data.allocations, t))
    const budgets = budgetRows(data, t).filter((r) => r.budget > 0)
    const debts = data.debts.filter((d) => !d.archived).map((d) => debtStatus(d, data, t)).filter((s) => s.remaining > 0)
    const rec = detectRecurring(data, t)
    return { risk, s, pay, p, goals, budgets, debts, rec, invested: balances(data, '9999-12-31', t).invested }
  }, [data, t])

  return (
    <>
      <PageHeader title="Planejamento" subtitle="Organize o que vem pela frente. Toque em uma área para ver os detalhes." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card to="/prevencao" icon={ShieldCheck} title="Prevenção" desc="Problemas que podem acontecer nos próximos 60 dias." status={STATUS[c.risk.status].title} />
        <Card to="/gastar" icon={Gauge} title="Quanto posso gastar" desc="Valor seguro por dia, semana e mês." status={c.s.free > 0 ? `${m(c.s.perDay)} por dia` : 'Sem folga este mês'} />
        <Card to="/calendario" icon={CalendarDays} title="Contas a pagar e receber" desc="Calendário, atrasadas e o que vai entrar." status={c.pay.count ? `${c.pay.count} ${plural(c.pay.count, 'conta', 'contas')} · ${m(c.pay.total)}` : 'Nada a pagar em 30 dias'} />
        <Card to="/programados" icon={Gift} title="Gastos programados" desc="Presentes, datas especiais e despesas futuras." status={c.p.next ? `Próximo: ${c.p.next.tx.description} (${relDay(c.p.next.tx.date)})` : 'Nada programado'} />
        <Card to="/metas" icon={Target} title="Metas" desc="Guardar dinheiro para o que importa." status={c.goals.length ? `${c.goals.length} ${plural(c.goals.length, 'meta', 'metas')} · ${Math.round((c.goals.reduce((a, g) => a + g.pct, 0) / c.goals.length) * 100)}% em média` : 'Crie sua primeira meta'} />
        <Card to="/orcamentos" icon={Wallet} title="Orçamentos" desc="Limite de gasto por categoria." status={c.budgets.length ? `${c.budgets.filter((r) => r.spent <= r.budget).length} de ${c.budgets.length} dentro do limite` : 'Defina limites'} />
        <Card to="/dividas" icon={Landmark} title="Dívidas" desc="Empréstimos, financiamentos e acordos." status={c.debts.length ? `Devendo ${m(c.debts.reduce((a, d) => a + d.remaining, 0))}` : 'Nenhuma dívida'} />
        <Card to="/assinaturas" icon={Repeat} title="Assinaturas e contas fixas" desc="O que se repete todo mês." status={c.rec.length ? `${m(c.rec.reduce((a, r) => a + r.amount, 0))} por mês` : 'Nada recorrente ainda'} />
        <Card to="/investimentos" icon={TrendingUp} title="Investimentos" desc="Quanto você tem investido e aportes." status={m(c.invested)} />
      </div>
    </>
  )
}
