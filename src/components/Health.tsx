import { useState } from 'react'
import { CircleCheck, CircleAlert, Info } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { healthScore } from '@/lib/finance'
import type { DataSet } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Bar } from '@/components/bits'

export function Ring({ score, size = 96 }: { score: number | null; size?: number }) {
  const r = 42, c = 2 * Math.PI * r, f = score == null ? 0 : score / 100
  const color = score == null ? 'var(--muted-foreground)' : score >= 80 ? 'var(--positive)' : score >= 60 ? 'var(--chart-1)' : score >= 40 ? 'var(--warning)' : 'var(--negative)'
  return (
    <svg viewBox="0 0 100 100" style={{ width: size, height: size }} role="img" aria-label={`Nota ${score ?? 'indisponível'} de 100`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--muted)" strokeWidth="9" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(c * f).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 50 50)" className="transition-all duration-700" />
      <text x="50" y="55" textAnchor="middle" className="fill-foreground" style={{ font: '600 24px var(--font-sans)' }}>{score ?? '–'}</text>
    </svg>
  )
}

export function HealthCard({ data }: { data: DataSet }) {
  const h = healthScore(data)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex items-center gap-4 rounded-2xl border bg-card p-5 text-left transition hover:border-primary/40 hover:shadow-sm">
        <Ring score={h.score} size={84} />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Saúde financeira</p>
          <p className="text-lg font-semibold">{h.score == null ? 'Aguardando dados' : h.level}</p>
          <p className="text-xs text-muted-foreground underline-offset-2 hover:underline">Ver critérios e como melhorar</p>
        </div>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Saúde financeira: {h.score ?? '–'}/100</DialogTitle>
            <DialogDescription>{h.score == null ? 'A nota aparece depois de pelo menos 5 movimentações registradas. Veja abaixo como cada critério será avaliado.' : `Nota calculada com critérios transparentes, a partir das suas movimentações${h.months ? ` (média de ${h.months} meses fechados)` : ''}.`}</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-3">
            {h.items.map((i) => {
              const s = i.score ?? 0
              return (
                <li key={i.key} className="rounded-xl border p-3">
                  <div className="flex items-center gap-2">
                    {s >= 0.7 ? <CircleCheck className="size-4 text-positive" /> : <CircleAlert className={cn('size-4', s >= 0.4 ? 'text-warning-ink' : 'text-negative')} />}
                    <span className="flex-1 text-sm font-medium">{i.label}</span>
                    <span className="tnum text-xs text-muted-foreground">{Math.round(s * i.weight)}/{i.weight} pts</span>
                  </div>
                  <Bar value={s} tone={s >= 0.7 ? 'primary' : s >= 0.4 ? 'warn' : 'bad'} className="my-2" />
                  <p className="text-xs text-muted-foreground">{i.value} · {i.explain}</p>
                  <p className="mt-1 flex gap-1.5 text-xs"><Info className="mt-0.5 size-3 shrink-0" />{i.action}</p>
                </li>
              )
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
