import type { ReactNode, SelectHTMLAttributes } from 'react'
import {
  Briefcase, Car, CircleDashed, GraduationCap, HeartPulse, House, Loader2, PartyPopper, PiggyBank, Plug, Plus, Receipt,
  Repeat, ShoppingBag, ShoppingCart, Sparkles, TrendingUp, Undo2, Utensils, Wallet, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { brl } from '@/lib/format'
import { useStore } from '@/lib/store'

const ICONS: Record<string, LucideIcon> = {
  home: House, plug: Plug, 'shopping-cart': ShoppingCart, car: Car, 'heart-pulse': HeartPulse, 'graduation-cap': GraduationCap,
  briefcase: Briefcase, receipt: Receipt, utensils: Utensils, 'party-popper': PartyPopper, repeat: Repeat, 'shopping-bag': ShoppingBag,
  sparkles: Sparkles, 'circle-dashed': CircleDashed, 'trending-up': TrendingUp, wallet: Wallet, 'piggy-bank': PiggyBank, 'undo-2': Undo2, plus: Plus,
}
export function CatIcon({ icon, className }: { icon?: string | null; className?: string }) {
  const I = (icon && ICONS[icon]) || CircleDashed
  return <I className={cn('size-4', className)} aria-hidden />
}

/** Valor em reais que respeita o "ocultar valores". */
export function Money({ value, className, signed, tone }: { value: number; className?: string; signed?: boolean; tone?: 'auto' | 'pos' | 'neg' }) {
  const { hidden } = useStore()
  const t = tone === 'auto' ? (value < 0 ? 'neg' : value > 0 ? 'pos' : undefined) : tone
  const txt = signed && value > 0 ? `+${brl(value)}` : brl(value)
  return (
    <span className={cn('tnum whitespace-nowrap', t === 'pos' && 'text-positive', t === 'neg' && 'text-negative', hidden && 'money-hidden', className)} aria-label={hidden ? 'valor oculto' : undefined}>
      {hidden ? 'R$ ••••' : txt}
    </span>
  )
}

/** Valor com sinal e cor: entrada "+ R$" em verde, saída "− R$" em vermelho, neutro sem sinal. */
export function Flow({ value, dir, className }: { value: number; dir: 'in' | 'out' | 'neutral'; className?: string }) {
  const { hidden } = useStore()
  const txt = hidden ? 'R$ ••••' : `${dir === 'in' ? '+ ' : dir === 'out' ? '− ' : ''}${brl(Math.abs(value))}`
  return <span className={cn('tnum whitespace-nowrap', dir === 'in' && 'text-positive', dir === 'out' && 'text-negative', dir === 'neutral' && 'text-muted-foreground', hidden && 'money-hidden', className)}>{txt}</span>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Panel({ title, action, children, className, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('rounded-2xl border bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-10 text-center">
      <div className="mb-1 flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground"><Icon className="size-5" /></div>
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5 text-sm', className)}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function NSelect({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn('h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30', className)}
      {...props}
    >
      {children}
    </select>
  )
}

export function Seg<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="radiogroup" className={cn('inline-flex rounded-lg bg-muted p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn('rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition', value === o.value && 'bg-background text-foreground shadow-sm')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, sub, onClick, highlight }: { label: string; value: ReactNode; sub?: ReactNode; onClick?: () => void; highlight?: boolean }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      className={cn('flex flex-col gap-1 rounded-2xl border bg-card p-4 text-left transition', onClick && 'hover:border-primary/40 hover:shadow-sm', highlight && 'border-primary/30 bg-accent/60')}
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tracking-tight">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </Tag>
  )
}

export function Bar({ value, tone = 'primary', className }: { value: number; tone?: 'primary' | 'warn' | 'bad' | 'muted'; className?: string }) {
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', tone === 'primary' && 'bg-primary', tone === 'warn' && 'bg-warning', tone === 'bad' && 'bg-negative', tone === 'muted' && 'bg-muted-foreground/40')}
        style={{ width: `${Math.max(0, Math.min(100, value * 100)).toFixed(1)}%` }}
      />
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-muted-foreground', className)} aria-label="Carregando" />
}

export const inputMoney = 'tnum text-right'
