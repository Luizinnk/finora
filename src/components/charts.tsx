import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { brl, compact, fmtMonthShort, parts, fmtDayMonth } from '@/lib/format'
import { useStore } from '@/lib/store'

export const SERIES = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)']
const axis = { fontSize: 11, fill: 'var(--muted-foreground)' }

function Tip({ active, payload, label, fmtLabel }: { active?: boolean; payload?: { name: string; value: number; color?: string; payload?: { fill?: string } }[]; label?: string; fmtLabel?: (l: string) => string }) {
  const { hidden } = useStore()
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      {label && <div className="mb-1 font-medium">{fmtLabel ? fmtLabel(label) : label}</div>}
      {payload.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground"><i className="inline-block size-2 rounded-sm" style={{ background: p.color || p.payload?.fill }} />{p.name}</span>
          <b className="tnum">{hidden ? 'R$ ••••' : brl(p.value)}</b>
        </div>
      ))}
    </div>
  )
}

const yTick = (hidden: boolean) => (v: number) => (hidden ? '' : Math.abs(v) >= 10000 ? compact(v) : String(Math.round(v)))

export function CategoryDonut({ data }: { data: { name: string; value: number }[] }) {
  const { hidden } = useStore()
  const total = data.reduce((a, b) => a + b.value, 0)
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative size-44 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={1.5} stroke="var(--card)" strokeWidth={2} isAnimationActive>
              {data.map((d, i) => <Cell key={d.name} fill={i < 8 ? SERIES[i] : 'var(--chart-other)'} />)}
            </Pie>
            <Tooltip content={<Tip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted-foreground">Total</span>
          <span className={`tnum text-sm font-semibold ${hidden ? 'money-hidden' : ''}`}>{hidden ? 'R$ ••••' : brl(total)}</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {data.slice(0, 8).map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <i className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: SERIES[i] }} />
            <span className="flex-1 truncate">{d.name}</span>
            <span className="tnum text-muted-foreground">{total ? Math.round((d.value / total) * 100) : 0}%</span>
            <span className={`tnum w-24 text-right font-medium ${hidden ? 'money-hidden' : ''}`}>{hidden ? '••••' : brl(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Saldo previsto dia a dia, com a linha do zero para enxergar quando falta dinheiro. */
export function CashflowChart({ data }: { data: { date: string; balance: number }[] }) {
  const { hidden } = useStore()
  return (
    <div className="h-56">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="cf" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="date" tickFormatter={fmtDayMonth} tick={axis} axisLine={false} tickLine={false} minTickGap={40} />
          <YAxis tickFormatter={yTick(hidden)} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<Tip fmtLabel={fmtDayMonth} />} />
          <ReferenceLine y={0} stroke="var(--negative)" strokeDasharray="4 4" />
          <Area type="stepAfter" dataKey="balance" name="Saldo previsto" stroke="var(--primary)" strokeWidth={2} fill="url(#cf)" dot={false} activeDot={{ r: 4 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function NetWorthChart({ data }: { data: { month: string; netWorth: number }[] }) {
  const { hidden } = useStore()
  return (
    <div className="h-52">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" tickFormatter={fmtMonthShort} tick={axis} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={yTick(hidden)} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<Tip fmtLabel={fmtMonthShort} />} />
          <Area type="monotone" dataKey="netWorth" name="Tudo o que você tem" stroke="var(--primary)" strokeWidth={2} fill="url(#nw)" dot={false} activeDot={{ r: 4 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function IncomeExpenseChart({ data }: { data: { label: string; income: number; incomePending: number; expenses: number }[] }) {
  const { hidden } = useStore()
  const rows = data.map((d) => ({ label: d.label, Receitas: d.income + d.incomePending, Despesas: d.expenses }))
  return (
    <div className="h-52">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tickFormatter={fmtMonthShort} tick={axis} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={yTick(hidden)} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<Tip fmtLabel={fmtMonthShort} />} cursor={{ fill: 'var(--muted)', opacity: 0.6 }} />
          <Bar dataKey="Receitas" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="Despesas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function ProjectionChart({ data }: { data: { date: string; balance: number }[] }) {
  const { hidden } = useStore()
  return (
    <div className="h-40">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="pj" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.2} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="date" tickFormatter={(d: string) => String(parts(d).d)} tick={axis} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis tickFormatter={yTick(hidden)} tick={axis} axisLine={false} tickLine={false} width={44} />
          <ReferenceLine y={0} stroke="var(--negative)" strokeDasharray="3 3" />
          <Tooltip content={<Tip fmtLabel={(d) => `Dia ${parts(d).d}`} />} />
          <Area type="monotone" dataKey="balance" name="Saldo previsto" stroke="var(--chart-1)" strokeWidth={2} fill="url(#pj)" dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
