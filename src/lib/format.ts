// Formatação (BRL, datas em pt-BR) e utilidades de datas sem fuso horário (AAAA-MM-DD).

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const numFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const compactFmt = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
export const brl = (v: number) => brlFmt.format(round2(v) || 0)
export const num = (v: number) => numFmt.format(round2(v) || 0)
export const int = (v: number) => intFmt.format(v)
export const compact = (v: number) => compactFmt.format(v)
export const pct = (v: number) => `${intFmt.format(Math.round(v * 100))}%`
export const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0)
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
export const parts = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return { y, m: m - 1, d }
}
export const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate()
export const today = () => {
  const t = new Date()
  return ymd(t.getFullYear(), t.getMonth(), t.getDate())
}
export const addDays = (s: string, n: number) => {
  const { y, m, d } = parts(s)
  const t = new Date(y, m, d + n)
  return ymd(t.getFullYear(), t.getMonth(), t.getDate())
}
export const addMonths = (s: string, k: number) => {
  const { y, m, d } = parts(s)
  const t = new Date(y, m + k, 1)
  return ymd(t.getFullYear(), t.getMonth(), Math.min(d, daysIn(t.getFullYear(), t.getMonth())))
}
export const monthStart = (s: string) => `${s.slice(0, 7)}-01`
export const monthEnd = (s: string) => {
  const { y, m } = parts(s)
  return ymd(y, m, daysIn(y, m))
}
export const diffDays = (a: string, b: string) => {
  const x = parts(a), z = parts(b)
  return Math.round((Date.UTC(z.y, z.m, z.d) - Date.UTC(x.y, x.m, x.d)) / 864e5)
}
export const fmtDate = (s: string) => {
  const { y, m, d } = parts(s)
  return `${pad(d)}/${pad(m + 1)}/${y}`
}
export const fmtDayMonth = (s: string) => {
  const { m, d } = parts(s)
  return `${d} ${MONTHS_SHORT[m]}`
}
export const fmtMonth = (s: string) => {
  const { y, m } = parts(s)
  return `${cap(MONTHS[m])} de ${y}`
}
export const fmtMonthShort = (s: string) => {
  const { y, m } = parts(s)
  return `${MONTHS_SHORT[m]}/${String(y).slice(2)}`
}
export const weekday = (s: string) => {
  const { y, m, d } = parts(s)
  return WEEKDAYS[new Date(y, m, d).getDay()]
}
export const relDay = (s: string) => {
  const n = diffDays(today(), s)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  if (n > 1 && n < 7) return `em ${n} dias`
  if (n < -1 && n > -7) return `há ${-n} dias`
  return fmtDayMonth(s)
}

/** Normaliza texto: minúsculas, sem acentos, sem pontuação. */
export const norm = (s: string | null | undefined) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9&$ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** "1.234,56" → 1234.56 · "12,5" → 12.5 · "R$ 30" → 30 · "1,234.56" → 1234.56 */
export function parseMoney(input: string | number | null | undefined): number {
  if (typeof input === 'number') return input
  let s = String(input ?? '').replace(/R\$|\s| /gi, '')
  if (!s) return NaN
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.')
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (lc > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.')
  else if (ld > -1 && (s.split('.').length > 2 || /^[-+]?\d{1,3}\.\d{3}$/.test(s))) s = s.replace(/\./g, '')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN
  const v = parseFloat(s)
  return neg ? -v : v
}

export const uid = () => crypto.randomUUID()
