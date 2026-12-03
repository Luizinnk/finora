import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { HealthCard } from '@/components/Health'
import { toPay } from '@/lib/insights'
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { useData } from '@/lib/store'
import { balances, catIndex, catLabel, goalProgress, kindOf, projection } from '@/lib/finance'
import { ask } from '@/lib/assistant'
import { addDays, addMonths, brl, cap, fmtDate, fmtMonth, monthEnd, monthStart, parts, pct, sum, today, ymd } from '@/lib/format'
import { PAY_LABEL, STATUS_LABEL, type Tx } from '@/lib/types'
import { Money, PageHeader, Panel, Seg } from '@/components/bits'
import { Button } from '@/components/ui/button'

type Period = 'semana' | 'mes' | 'ano'
function range(p: Period, ref: string) {
  if (p === 'semana') { const { y, m, d } = parts(ref); const dow = new Date(y, m, d).getDay(); const from = addDays(ref, -((dow + 6) % 7)); return { from, to: addDays(from, 6), label: `Semana de ${fmtDate(from)} a ${fmtDate(addDays(from, 6))}` } }
  if (p === 'ano') { const y = parts(ref).y; return { from: ymd(y, 0, 1), to: ymd(y, 11, 31), label: `Ano de ${y}` } }
  return { from: monthStart(ref), to: monthEnd(ref), label: cap(fmtMonth(ref)) }
}
function stats(txs: Tx[], from: string, to: string, idx: ReturnType<typeof catIndex>) {
  const list = txs.filter((x) => x.date >= from && x.date <= to && x.status !== 'previsto')
  const inc = sum(list.filter((x) => x.type === 'receita' && !x.card_id).map((x) => x.amount))
  const exp = list.filter((x) => x.type === 'despesa')
  const cons = sum(exp.filter((x) => kindOf(x, idx) !== 'investimento').map((x) => x.amount))
  const byCat = new Map<string, number>()
  for (const x of exp) { const r = idx.root(x.category_id); const k = r?.name ?? 'Sem categoria'; byCat.set(k, (byCat.get(k) ?? 0) + x.amount) }
  return { list, inc, exp: sum(exp.map((x) => x.amount)), cons, byCat, top: [...exp].sort((a, b) => b.amount - a.amount).slice(0, 5) }
}

export function Reports() {
  const { data } = useData()
  const [p, setP] = useState<Period>('mes')
  const [ref, setRef] = useState(addMonths(today(), -1))
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const r = range(p, ref)
  const prevRef = p === 'semana' ? addDays(ref, -7) : p === 'ano' ? addMonths(ref, -12) : addMonths(ref, -1)
  const pr = range(p, prevRef)
  const cur = useMemo(() => stats(data.transactions, r.from, r.to, idx), [data, r.from, r.to, idx])
  const prev = useMemo(() => stats(data.transactions, pr.from, pr.to, idx), [data, pr.from, pr.to, idx])
  const nwStart = balances(data, addDays(r.from, -1)).netWorth, nwEnd = balances(data, r.to).netWorth
  const cats = [...cur.byCat.entries()].sort((a, b) => b[1] - a[1])
  const recs = [ask('Onde estou gastando dinheiro demais?', data), ask('Quanto posso economizar?', data)]
  const navigate = useNavigate()
  const pj = projection(data)
  const move = (k: number) => setRef(p === 'semana' ? addDays(ref, 7 * k) : p === 'ano' ? addMonths(ref, 12 * k) : addMonths(ref, k))

  const rows = cur.list.map((x) => ({
    Data: fmtDate(x.date), Descrição: x.description, Tipo: x.type, Categoria: catLabel(x.category_id, idx),
    Conta: data.accounts.find((a) => a.id === x.account_id)?.name ?? '', Cartão: data.cards.find((c) => c.id === x.card_id)?.name ?? '',
    Pagamento: x.payment_method ? PAY_LABEL[x.payment_method] : '', Situação: STATUS_LABEL[x.status], Valor: x.type === 'receita' ? x.amount : -x.amount,
  }))
  const fname = `finora-relatorio-${r.from}_${r.to}`
  const download = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) }
  const csv = () => {
    const head = Object.keys(rows[0] ?? { Data: '' })
    const q = (v: unknown) => { const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    download(new Blob([`﻿${[head.join(';'), ...rows.map((o) => head.map((h) => q((o as Record<string, unknown>)[h])).join(';'))].join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `${fname}.csv`)
  }
  const xlsx = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      { Indicador: 'Dinheiro que entrou', Valor: cur.inc }, { Indicador: 'Dinheiro que saiu', Valor: cur.exp }, { Indicador: 'Resultado', Valor: cur.inc - cur.exp },
      { Indicador: 'Tudo o que você tinha no início', Valor: nwStart }, { Indicador: 'Tudo o que você tinha no fim', Valor: nwEnd },
    ]), 'Resumo')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cats.map(([Categoria, Valor]) => ({ Categoria, Valor }))), 'Categorias')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Movimentações')
    XLSX.writeFile(wb, `${fname}.xlsx`)
    toast.success('Planilha gerada.')
  }

  const Line = ({ label, a, b, inverse }: { label: string; a: number; b: number; inverse?: boolean }) => {
    const d = b ? (a - b) / b : 0
    return (
      <div className="flex items-center justify-between py-2 text-sm">
        <span>{label}</span>
        <span className="flex items-center gap-3"><Money value={a} className="font-semibold" />{b ? <span className={`w-20 text-right text-xs ${(inverse ? d < 0 : d > 0) ? 'text-positive' : 'text-negative'}`}>{d > 0 ? '▲' : '▼'} {pct(Math.abs(d))}</span> : <span className="w-20" />}</span>
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Relatórios" subtitle={r.label} actions={<>
        <Button variant="outline" onClick={() => window.print()}><Printer /> PDF</Button>
        <Button variant="outline" onClick={xlsx} disabled={!rows.length}><FileSpreadsheet /> Excel</Button>
        <Button variant="outline" onClick={csv} disabled={!rows.length}><FileDown /> CSV</Button>
      </>} />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Seg value={p} onChange={setP} options={[{ value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mês' }, { value: 'ano', label: 'Ano' }]} />
        <Button variant="ghost" size="sm" onClick={() => move(-1)}>‹ Anterior</Button>
        <Button variant="ghost" size="sm" onClick={() => move(1)}>Próximo ›</Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Entrou e saiu" action={<span className="text-xs text-muted-foreground">comparado ao período anterior</span>}>
          <div className="divide-y">
            <Line label="Dinheiro que entrou" a={cur.inc} b={prev.inc} />
            <Line label="Dinheiro que saiu" a={cur.exp} b={prev.exp} inverse />
            <Line label="Resultado do período" a={cur.inc - cur.exp} b={prev.inc - prev.exp} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">Você conseguiu guardar {cur.inc ? pct((cur.inc - cur.cons) / cur.inc) : '–'} do que entrou ({brl(cur.inc - cur.cons)}).</p>
        </Panel>
        <Panel title="Tudo o que você tem" action={<span className="text-xs text-muted-foreground">contas + investimentos − cartões</span>}>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2 text-sm">
            <div><p className="text-xs text-muted-foreground">No início</p><Money value={nwStart} className="text-lg font-semibold" /></div>
            <div><p className="text-xs text-muted-foreground">No fim</p><Money value={nwEnd} className="text-lg font-semibold" /></div>
            <div><p className="text-xs text-muted-foreground">Variação</p><Money value={nwEnd - nwStart} tone="auto" signed className="text-lg font-semibold" /></div>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">Como seu dinheiro deve ficar no fim deste mês: {brl(pj.end)} nas contas.</p>
        </Panel>
        <Panel title="Gastos por categoria" action={<span className="text-xs text-muted-foreground">toque para ver as movimentações</span>}>
          {cats.length ? (
            <ul className="grid gap-2 text-sm">
              {cats.slice(0, 10).map(([n, v]) => {
                const id = data.categories.find((c) => !c.parent_id && c.name === n)?.id
                return (
                  <li key={n}>
                    <button onClick={() => navigate(`/extrato?${new URLSearchParams({ ...(id ? { categoria: id } : { q: n }), mes: r.from }).toString()}`)} className="group block w-full text-left">
                      <span className="flex justify-between"><span className="group-hover:text-primary">{n}</span><span className="flex gap-3"><span className="text-muted-foreground">{pct(v / (cur.exp || 1))}</span><Money value={v} className="w-24 text-right font-medium" /></span></span>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-[var(--chart-2)] group-hover:opacity-80" style={{ width: `${Math.max(2, (v / (cats[0][1] || 1)) * 100)}%` }} /></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Sem gastos no período.</p>}
        </Panel>
        <Panel title="Maiores gastos">
          {cur.top.length ? <ul className="divide-y text-sm">{cur.top.map((x) => <li key={x.id}><button onClick={() => navigate(`/extrato?${new URLSearchParams({ q: x.description, mes: r.from }).toString()}`)} className="flex w-full justify-between py-1.5 text-left hover:text-primary"><span className="truncate">{x.description} <span className="text-xs text-muted-foreground">· {fmtDate(x.date)}</span></span><Money value={x.amount} className="font-medium" /></button></li>)}</ul> : <p className="text-sm text-muted-foreground">Sem gastos no período.</p>}
        </Panel>
        <Panel title="Contas que vêm por aí">
          {(() => { const tp = toPay(data); return <p className="text-sm">Nos próximos 30 dias: <b>{tp.count}</b> {tp.count === 1 ? 'conta ou fatura' : 'contas e faturas'}, somando <Money value={tp.total} className="font-semibold" />. <button onClick={() => navigate('/calendario')} className="text-primary hover:underline">Ver lista</button></p> })()}
        </Panel>
        <HealthCard data={data} />
        <Panel title="Metas">
          {data.goals.length ? <ul className="divide-y text-sm">{data.goals.filter((g) => !g.archived).map((g) => { const gp = goalProgress(g, data.allocations); return <li key={g.id} className="flex justify-between py-1.5"><span>{g.icon} {g.name}</span><span>{pct(gp.pct)} · <Money value={gp.saved} /></span></li> })}</ul> : <p className="text-sm text-muted-foreground">Nenhuma meta cadastrada.</p>}
        </Panel>
        <Panel title="Oportunidades de economia">
          {recs.map((a) => <div key={a.title} className="mb-3 text-sm"><p className="font-medium">{a.title}</p><ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{a.lines.slice(0, 3).map((l, i) => <li key={i}>{l.replace(/\*\*/g, '')}</li>)}</ul></div>)}
        </Panel>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">O PDF usa a impressão do navegador: escolha “Salvar como PDF”. Relatórios automáticos por e-mail ainda não estão ativos (precisam de tarefa agendada no servidor).</p>
    </>
  )
}
