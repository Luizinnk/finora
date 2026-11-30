import { useMemo, useState } from 'react'
import { AlertTriangle, Repeat, TrendingUp } from 'lucide-react'
import { useData } from '@/lib/store'
import { catIndex, catLabel, detectRecurring, safeToSpend } from '@/lib/finance'
import { brl, fmtDate, sum } from '@/lib/format'
import { EmptyState, Money, PageHeader, Panel } from '@/components/bits'

export function Subscriptions() {
  const { data } = useData()
  const rec = useMemo(() => detectRecurring(data), [data])
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const [sim, setSim] = useState<Set<string>>(new Set())
  const s = useMemo(() => safeToSpend(data), [data])
  const subs = rec.filter((r) => r.isSubscription)
  const others = rec.filter((r) => !r.isSubscription)
  const monthly = sum(rec.map((r) => r.amount))
  const saving = sum(rec.filter((r) => sim.has(r.key)).map((r) => r.amount))
  const toggle = (k: string) => setSim((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })

  const Row = ({ r }: { r: (typeof rec)[number] }) => (
    <li className="flex items-center gap-3 py-3">
      <input type="checkbox" checked={sim.has(r.key)} onChange={() => toggle(r.key)} className="size-4 accent-[var(--primary)]" aria-label={`Simular cancelar ${r.name}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{r.name}</p>
        <p className="truncate text-xs text-muted-foreground">{catLabel(r.categoryId, idx)} · próxima {fmtDate(r.next)} · há {r.months} {r.months === 1 ? 'mês' : 'meses'}</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {r.priceChanged && r.previous != null && <span className="inline-flex items-center gap-1 rounded-full bg-warning/20 px-2 py-0.5 text-[11px] text-warning-ink"><TrendingUp className="size-3" /> reajuste: {brl(r.previous)} → {brl(r.amount)}</span>}
          {r.isSubscription && r.amount >= 50 && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-negative">assinatura cara</span>}
          {r.isSubscription && r.months >= 6 && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">você ainda usa?</span>}
        </div>
      </div>
      <div className="text-right"><Money value={r.amount} className="text-sm font-semibold" /><p className="text-xs text-muted-foreground"><Money value={r.annual} />/ano</p></div>
    </li>
  )

  return (
    <>
      <PageHeader title="Assinaturas e recorrentes" subtitle={<>Cobranças que se repetem todo mês: <Money value={monthly} className="font-medium text-foreground" />/mês · <Money value={monthly * 12} />/ano</>} />
      {!rec.length ? <EmptyState icon={Repeat} title="Nada recorrente ainda" text="Com 2 meses de histórico eu identifico assinaturas e contas fixas sozinho. Você também pode marcar uma movimentação como recorrente." /> : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="grid gap-4">
            {subs.length > 0 && <Panel title={`Assinaturas (${subs.length})`}><ul className="divide-y">{subs.map((r) => <Row key={r.key} r={r} />)}</ul></Panel>}
            {others.length > 0 && <Panel title={`Contas e gastos recorrentes (${others.length})`}><ul className="divide-y">{others.map((r) => <Row key={r.key} r={r} />)}</ul></Panel>}
          </div>
          <Panel title="Simular cancelamentos" className="self-start">
            {saving ? (
              <div className="grid gap-2 text-sm">
                <p>Cancelando os itens marcados, você economizaria:</p>
                <p><Money value={saving} className="text-2xl font-semibold text-positive" /> <span className="text-muted-foreground">por mês</span></p>
                <p><Money value={saving * 12} className="font-semibold" /> <span className="text-muted-foreground">por ano</span></p>
                <p className="text-muted-foreground">O “pode gastar por dia” do próximo mês subiria cerca de {brl(saving / 30)}.</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">Marque os itens à esquerda para ver quanto você economizaria. Hoje você pode gastar {brl(s.perDay)} por dia.</p>}
            <p className="mt-4 flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground"><AlertTriangle className="size-4 shrink-0" />O FINORA só simula. Nenhum cancelamento ou pagamento é feito sem você.</p>
          </Panel>
        </div>
      )}
    </>
  )
}
