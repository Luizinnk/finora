import { useId } from 'react'

// Marca FINORA: barras ascendentes dentro de um quadrado esmeralda.
export function Mark({ className = 'size-7' }: { className?: string }) {
  const id = useId() // cada cópia do logo tem o próprio degradê (evita sumir quando outra cópia está oculta)
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#10b981" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <rect x="8" y="17" width="4" height="7" rx="2" fill="#fff" opacity=".7" />
      <rect x="14" y="12" width="4" height="12" rx="2" fill="#fff" opacity=".85" />
      <rect x="20" y="8" width="4" height="16" rx="2" fill="#fff" />
    </svg>
  )
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <Mark />
      {!compact && <span className="text-[17px] font-semibold tracking-[0.14em] max-[374px]:hidden">FINORA</span>}
    </span>
  )
}
