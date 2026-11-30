// Importação de extratos (CSV, OFX) e do backup do tabgasto.
import { norm, parseMoney, ymd } from './format'

export interface ImportRow {
  date: string
  description: string
  amount: number // sempre positivo
  type: 'receita' | 'despesa'
  categoryName?: string
  paid: boolean
  hash: string
  include: boolean
}

export function parseCSV(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const count = (ch: string) => first.split(ch).length - 1
  const delim = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += ch
    } else if (ch === '"' && cell === '') q = true
    else if (ch === delim) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export function parseDateAny(s: string): string | null {
  const v = String(s ?? '').trim()
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return valid(+m[1], +m[2] - 1, +m[3])
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return valid(y, +m[2] - 1, +m[1]) }
  m = v.match(/^(\d{4})(\d{2})(\d{2})/) // OFX: 20261105...
  if (m) return valid(+m[1], +m[2] - 1, +m[3])
  return null
}
function valid(y: number, m: number, d: number) {
  const dt = new Date(y, m, d)
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d && y > 1900 ? ymd(y, m, d) : null
}

const hashOf = (date: string, amount: number, desc: string) => `${date}|${amount.toFixed(2)}|${norm(desc).slice(0, 40)}`

/** positiveIs: como tratar valores positivos quando não há coluna de tipo. */
export function rowsFromCSV(text: string, positiveIs: 'auto' | 'receita' | 'despesa' = 'auto') {
  const rows = parseCSV(text)
  if (rows.length < 2) return { rows: [] as ImportRow[], skipped: 0, error: 'O arquivo não tem linhas para importar.' }
  const head = rows[0].map((h) => norm(h))
  const find = (re: RegExp) => head.findIndex((h) => re.test(h))
  const idx = {
    date: find(/^(data|dt|date)\b/),
    desc: find(/descri|histor|lancamento|estabelecimento|^nome|^titulo|^title|memo|detalhe/),
    amount: find(/^valor|quantia|montante|^amount|^preco/),
    debit: find(/^(debito|saida|debit)/),
    credit: find(/^(credito|entrada|credit)/),
    type: find(/^tipo|natureza/),
    category: find(/categ/),
    paid: find(/^pago|^status|situacao/),
  }
  if (idx.date < 0 || (idx.amount < 0 && idx.debit < 0 && idx.credit < 0)) {
    return { rows: [], skipped: 0, error: 'Não encontrei as colunas de data e valor na primeira linha.' }
  }
  const parsed: { date: string; desc: string; v: number; r: string[] }[] = []
  let skipped = 0
  for (const r of rows.slice(1)) {
    const date = parseDateAny(r[idx.date])
    let v = NaN
    if (idx.amount >= 0) v = parseMoney(r[idx.amount])
    else {
      const d = idx.debit >= 0 ? parseMoney(r[idx.debit]) : NaN
      const c = idx.credit >= 0 ? parseMoney(r[idx.credit]) : NaN
      v = !Number.isNaN(c) && c ? Math.abs(c) : !Number.isNaN(d) && d ? -Math.abs(d) : NaN
    }
    if (!date || Number.isNaN(v) || !v) { skipped++; continue }
    parsed.push({ date, desc: (idx.desc >= 0 ? r[idx.desc] : '').trim() || 'Sem descrição', v, r })
  }
  const hasNeg = parsed.some((p) => p.v < 0), hasPos = parsed.some((p) => p.v > 0)
  const out: ImportRow[] = parsed.map(({ date, desc, v, r }) => {
    let type: 'receita' | 'despesa'
    if (idx.type >= 0) type = /^(entr|receit|credito|c$|\+)/.test(norm(r[idx.type])) ? 'receita' : 'despesa'
    else if (positiveIs === 'despesa') type = v > 0 ? 'despesa' : 'receita'
    else if (positiveIs === 'receita') type = v > 0 ? 'receita' : 'despesa'
    else type = hasNeg && hasPos ? (v > 0 ? 'receita' : 'despesa') : 'despesa'
    const amount = Math.abs(v)
    return {
      date, description: desc, amount, type,
      categoryName: idx.category >= 0 ? r[idx.category]?.trim() || undefined : undefined,
      paid: idx.paid >= 0 ? /^(sim|s|x|pago|recebido|true|1|ok)$/i.test(r[idx.paid]?.trim() ?? '') : true,
      hash: hashOf(date, amount, desc), include: true,
    }
  })
  return { rows: out, skipped }
}

export function rowsFromOFX(text: string) {
  const out: ImportRow[] = []
  const blocks = text.split(/<STMTTRN>/i).slice(1)
  const tag = (b: string, name: string) => b.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? ''
  let skipped = 0
  for (const b of blocks) {
    const date = parseDateAny(tag(b, 'DTPOSTED'))
    const v = parseFloat(tag(b, 'TRNAMT').replace(',', '.'))
    const desc = tag(b, 'MEMO') || tag(b, 'NAME') || 'Sem descrição'
    if (!date || Number.isNaN(v) || !v) { skipped++; continue }
    const fit = tag(b, 'FITID')
    out.push({ date, description: desc, amount: Math.abs(v), type: v > 0 ? 'receita' : 'despesa', paid: true, hash: fit ? `ofx:${fit}` : hashOf(date, Math.abs(v), desc), include: true })
  }
  return { rows: out, skipped, error: blocks.length ? undefined : 'Não encontrei transações neste arquivo OFX.' }
}

/** Backup JSON do tabgasto → linhas para importar. */
export function rowsFromTabgasto(text: string) {
  let data: { categories?: { id: string; name: string }[]; entries?: Record<string, unknown>[] }
  try { data = JSON.parse(text) } catch { return { rows: [], skipped: 0, error: 'Arquivo de backup inválido.' } }
  if (!Array.isArray(data.entries)) return { rows: [], skipped: 0, error: 'Este arquivo não parece ser um backup do tabgasto.' }
  const cats = new Map((data.categories ?? []).map((c) => [c.id, c.name]))
  let skipped = 0
  const rows: ImportRow[] = []
  for (const e of data.entries) {
    const date = parseDateAny(String(e.date ?? ''))
    const amount = Math.abs(Number(e.amount) || 0)
    if (!date || !amount) { skipped++; continue }
    const desc = String(e.desc ?? '').trim() || 'Sem descrição'
    const type = e.type === 'entrada' ? 'receita' : 'despesa'
    rows.push({ date, description: desc, amount, type, categoryName: cats.get(String(e.category ?? '')), paid: !!e.paid || date <= ymd(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) && e.paid !== false, hash: `tabgasto:${String(e.id)}`, include: true })
  }
  return { rows, skipped }
}
