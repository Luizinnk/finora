// Exportar tabelas para Excel, CSV e PDF (impressão do navegador → "Salvar como PDF").
export type Cell = string | number | null | undefined

const download = (blob: Blob, name: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function toCSV(head: string[], rows: Cell[][], fname: string) {
  const q = (v: Cell) => {
    const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v)
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  download(new Blob([`﻿${[head.map(q).join(';'), ...rows.map((r) => r.map(q).join(';'))].join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `${fname}.csv`)
}

export async function toXLSX(head: string[], rows: Cell[][], fname: string, sheet = 'Extrato') {
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows])
  ws['!cols'] = head.map((h, i) => ({ wch: Math.min(40, Math.max(h.length, ...rows.slice(0, 200).map((r) => String(r[i] ?? '').length)) + 2) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheet)
  XLSX.writeFile(wb, `${fname}.xlsx`)
}

const esc = (s: Cell) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Abre uma página limpa com a tabela e chama a impressão (no iPhone: Compartilhar › Imprimir › salvar PDF). */
export function toPDF(title: string, subtitle: string, head: string[], rows: Cell[][], money: number[] = []) {
  const w = window.open('', '_blank')
  if (!w) return false
  const fmt = (v: Cell, i: number) => (typeof v === 'number' && money.includes(i) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : esc(v))
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:12px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0}p{color:#555;margin:4px 0 16px}
table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}th{background:#f3f4f6;font-weight:600}
td.n{text-align:right;white-space:nowrap}@page{margin:14mm}</style></head><body>
<h1>${esc(title)}</h1><p>${esc(subtitle)}</p><table><thead><tr>${head.map((h, i) => `<th${money.includes(i) ? ' style="text-align:right"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${money.includes(i) ? ' class="n"' : ''}>${fmt(c, i)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<script>setTimeout(()=>{print()},300)</script></body></html>`)
  w.document.close()
  return true
}
