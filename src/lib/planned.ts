// Gastos programados: despesas futuras de uma vez só (ex.: presente de Natal, IPVA, viagem).
// Ficam guardadas como movimentações "previstas", então já entram no calendário, no
// "quanto posso gastar" do mês e nos lembretes.
import type { DataSet, Tx } from './types'
import { addDays, diffDays, parts, round2, sum, today as todayFn, ymd } from './format'

export const isPlanned = (x: Tx) =>
  x.type === 'despesa' && x.status !== 'pago' && x.recurrence === 'nenhuma' && !x.installment_group

/** Meses para juntar o dinheiro até a data (no mínimo 1). */
export const monthsUntil = (t: string, date: string) => {
  const a = parts(t), b = parts(date)
  return Math.max(1, b.y * 12 + b.m - (a.y * 12 + a.m))
}

export interface PlannedItem { tx: Tx; days: number; months: number; perMonth: number; late: boolean }

export function plannedList(data: DataSet, t = todayFn()) {
  const items: PlannedItem[] = data.transactions
    .filter((x) => isPlanned(x) && x.date >= addDays(t, -60))
    .map((x) => {
      const days = diffDays(t, x.date)
      const months = monthsUntil(t, x.date)
      return { tx: x, days, months, perMonth: days < 0 ? 0 : round2(x.amount / months), late: days < 0 }
    })
    .sort((a, b) => a.tx.date.localeCompare(b.tx.date))
  const future = items.filter((i) => !i.late)
  const year = future.filter((i) => i.days <= 365)
  return {
    items,
    late: items.filter((i) => i.late),
    future,
    totalYear: round2(sum(year.map((i) => i.tx.amount))),
    perMonth: round2(sum(year.map((i) => i.perMonth))),
    next: future[0] ?? null,
  }
}

// ---------- datas comemorativas ----------
const nthWeekday = (y: number, m: number, weekday: number, n: number) => {
  const first = new Date(y, m, 1).getDay()
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7
}
const easter = (y: number) => { // domingo de Páscoa (algoritmo de Meeus)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return ymd(y, month - 1, day)
}
const RULES: { key: string; label: string; cat: string; on: (y: number) => string }[] = [
  { key: 'natal', label: 'Natal', cat: 'Presentes › Natal', on: (y) => ymd(y, 11, 25) },
  { key: 'criancas', label: 'Dia das Crianças', cat: 'Presentes › Datas comemorativas', on: (y) => ymd(y, 9, 12) },
  { key: 'maes', label: 'Dia das Mães', cat: 'Presentes › Datas comemorativas', on: (y) => ymd(y, 4, nthWeekday(y, 4, 0, 2)) },
  { key: 'pais', label: 'Dia dos Pais', cat: 'Presentes › Datas comemorativas', on: (y) => ymd(y, 7, nthWeekday(y, 7, 0, 2)) },
  { key: 'namorados', label: 'Dia dos Namorados', cat: 'Presentes › Datas comemorativas', on: (y) => ymd(y, 5, 12) },
  { key: 'pascoa', label: 'Páscoa', cat: 'Presentes › Datas comemorativas', on: easter },
]
/** Próxima ocorrência de cada data comemorativa, em ordem de data. */
export function occasions(t = todayFn()) {
  const y = parts(t).y
  return RULES.map((r) => ({ ...r, date: r.on(y) >= t ? r.on(y) : r.on(y + 1) })).sort((a, b) => a.date.localeCompare(b.date))
}
