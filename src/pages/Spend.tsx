import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Info, ShieldCheck } from 'lucide-react'
import { useData } from '@/lib/store'
import { projection, safeToSpend } from '@/lib/finance'
import { fmtDate, today } from '@/lib/format'
import { Money, PageHeader, Panel } from '@/components/bits'
import { ProjectionChart } from '@/components/charts'
import { cn } from '@/lib/utils'

export function Spend() {
  const { data } = useData()
  const t = today()
  const { s, p } = useMemo(() => ({ s: safeToSpend(data, t), p: projection(data, t) }), [data, t])
  return (
    <>
      <PageHeader title="Quanto posso gastar?" subtitle={`Sem comprometer suas obrigações até ${fmtDate(s.until)} (${s.daysLeft} ${s.daysLeft === 1 ? 'dia' : 'dias'}).`} />
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Hoje', s.perDay], ['Nesta semana', s.perWeek], ['Até o fim do mês', s.perMonth]].map(([label, v], i) => (
          <div key={label as string} className={cn('rounded-2xl border p-5', i === 0 ? 'border-primary/30 bg-gradient-to-br from-accent to-card' : 'bg-card')}>
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <Money value={v as number} className="mt-1 block text-3xl font-semibold tracking-tight" />
          </div>
        ))}
      </div>
      {s.free <= 0 && (
        <p className="mt-4 rounded-xl bg-destructive/10 p-4 text-sm text-negative">
          Suas obrigações até o fim do mês passam do dinheiro disponível em <Money value={-s.free} />. Evite gastos que não sejam essenciais e veja abaixo o que pesa mais.
        </p>
      )}
      {s.incomeForecast > 0 && (
        <p className="mt-4 flex gap-2 rounded-xl border p-4 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Com receitas <b>apenas previstas</b> de <Money value={s.incomeForecast} /> (ainda não confirmadas), o valor por dia seria <Money value={s.perDayForecast} />. Os números acima usam só o que está confirmado.</span>
        </p>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel title="Como o cálculo é feito">
          <ul className="divide-y text-sm">
            {s.items.map((i) => (
              <li key={i.label} className="flex items-start gap-3 py-2.5">
                <span className={cn('mt-0.5 w-4 text-center font-semibold', i.sign > 0 ? 'text-positive' : 'text-negative')}>{i.sign > 0 ? '+' : '−'}</span>
                <div className="flex-1"><p>{i.label}</p><p className="text-xs text-muted-foreground">{i.note}</p></div>
                <Money value={i.amount} className="font-medium" />
              </li>
            ))}
            <li className="flex items-center gap-3 pt-3 font-semibold">
              <span className="w-4 text-center">=</span><span className="flex-1">Livre para gastar até o fim do mês</span><Money value={s.free} tone={s.free < 0 ? 'neg' : 'pos'} />
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Por dia = livre ÷ dias restantes (contando hoje). Por semana = 7 dias, sem passar do total livre.</p>
        </Panel>
        <Panel title="Saldo previsto até o fim do mês">
          <ProjectionChart data={p.series} />
          <p className="mt-2 text-xs text-muted-foreground">
            Começa em <Money value={p.start} />, inclui contas, receitas e faturas com data e um ritmo de <Money value={p.pace} />/dia em gastos do dia a dia
            (média dos últimos 60 dias, sem fixos e parcelas). Fecha o mês em <Money value={p.end} tone={p.end < 0 ? 'neg' : undefined} />.
          </p>
        </Panel>
      </div>
      <p className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4" /> Ajuste a margem de segurança em <Link to="/configuracoes" className="text-primary hover:underline">Configurações</Link> e a reserva em <Link to="/metas" className="text-primary hover:underline">Metas</Link>.
      </p>
    </>
  )
}
