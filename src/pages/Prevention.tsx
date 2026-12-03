import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CircleAlert, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useData } from '@/lib/store'
import { risks, simulateSpend } from '@/lib/risk'
import { fmtDate, parseMoney, plural, today } from '@/lib/format'
import { Field, Flow, Money, PageHeader, Panel } from '@/components/bits'
import { CashflowChart } from '@/components/charts'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export const STATUS = {
  ok: { icon: ShieldCheck, title: 'Tudo sob controle', text: 'Não encontrei nenhum problema nos próximos 60 dias.', cls: 'border-positive/40', ink: 'text-positive' },
  atencao: { icon: TriangleAlert, title: 'Pede atenção', text: 'Nada urgente, mas vale agir antes de virar problema.', cls: 'border-warning/50', ink: 'text-warning-ink' },
  risco: { icon: ShieldAlert, title: 'Precisa agir agora', text: 'Há um problema que pode custar dinheiro.', cls: 'border-negative/50', ink: 'text-negative' },
} as const

export function Prevention() {
  const { data, hidden } = useData()
  const t = today()
  const { status, list, flow } = useMemo(() => risks(data, t), [data, t])
  const [amount, setAmount] = useState('')
  const value = parseMoney(amount)
  const sim = value > 0 ? simulateSpend(flow, value) : null
  const S = STATUS[status]
  const next = flow.events.filter((e) => e.date >= t).slice(0, 8)

  return (
    <>
      <PageHeader title="Prevenção" subtitle="Eu olho os próximos 60 dias e aviso antes de o problema acontecer." />
      <div className={cn('flex items-center gap-4 rounded-2xl border-2 bg-card p-4 sm:p-5', S.cls)}>
        <S.icon className={cn('size-9 shrink-0', S.ink)} />
        <div className="min-w-0">
          <p className={cn('text-lg font-semibold', S.ink)}>{S.title}</p>
          <p className="text-sm text-muted-foreground">{list.length ? `${list.length} ${plural(list.length, 'ponto para olhar', 'pontos para olhar')}. ` : ''}{S.text}</p>
        </div>
      </div>

      {list.length > 0 && (
        <ul className={cn('mt-4 grid gap-3 lg:grid-cols-2', hidden && 'money-hidden')}>
          {list.map((r) => (
            <li key={r.id} className={cn('flex flex-col rounded-2xl border bg-card p-4', r.level === 'alta' && 'border-negative/40')}>
              <p className="flex gap-2 font-semibold"><CircleAlert className={cn('mt-0.5 size-5 shrink-0', r.level === 'alta' ? 'text-negative' : 'text-warning-ink')} />{r.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{r.why}</p>
              <p className="mt-2 text-sm"><b>O que fazer:</b> {r.action}</p>
              <Link to={r.to} className="mt-3 flex min-h-10 w-fit items-center gap-1 text-sm font-medium text-primary">Resolver <ArrowRight className="size-4" /></Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Como meu dinheiro ficará" action={<span className="text-xs text-muted-foreground">60 dias</span>}>
          <CashflowChart data={flow.series} />
          <p className="mt-3 text-sm text-muted-foreground">
            Menor saldo previsto: <Money value={flow.min.balance} tone={flow.min.balance < 0 ? 'neg' : undefined} className="font-semibold text-foreground" /> em {fmtDate(flow.min.date)}.
            {' '}Considera suas contas, faturas, dívidas, entradas previstas e cerca de <Money value={flow.pace} /> por dia de gastos do dia a dia.
          </p>
        </Panel>
        <div className="grid content-start gap-4">
          <Panel title="E se eu gastar?">
            <Field label="Valor da compra hoje (R$)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className="tnum text-lg" /></Field>
            {sim && (
              <p className={cn('mt-3 rounded-lg p-3 text-sm', sim.ok ? 'bg-accent text-accent-foreground' : 'bg-destructive/10 text-negative')}>
                {sim.ok ? <>Cabe. O menor saldo dos próximos 60 dias seria <Money value={sim.low} className="font-semibold" />, em {fmtDate(sim.date)}.</> : <>Não cabe com segurança: faltariam <Money value={-sim.low} className="font-semibold" /> em {fmtDate(sim.date)}.</>}
              </p>
            )}
          </Panel>
          <Panel title="Próximos movimentos">
            {next.length ? (
              <ul className="divide-y text-sm">
                {next.map((e, i) => (
                  <li key={i} className="flex items-center gap-3 py-2">
                    <span className="w-12 shrink-0 text-xs text-muted-foreground">{fmtDate(e.date).slice(0, 5)}</span>
                    <span className="min-w-0 flex-1 truncate">{e.label}{!e.certain && <span className="text-xs text-muted-foreground"> · previsto</span>}</span>
                    <Flow value={e.amount} dir={e.amount > 0 ? 'in' : 'out'} className="shrink-0 font-medium" />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Nenhuma conta ou entrada cadastrada para os próximos 60 dias.</p>}
          </Panel>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">É uma estimativa com o que está cadastrado, não uma garantia. Quanto mais completos os registros, melhor a previsão.</p>
    </>
  )
}
