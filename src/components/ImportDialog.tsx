import { useMemo, useState } from 'react'
import { FileUp } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field, Money, NSelect } from '@/components/bits'
import { useData, fail } from '@/lib/store'
import { rowsFromCSV, rowsFromOFX, rowsFromTabgasto, type ImportRow } from '@/lib/importers'
import { suggestCategory } from '@/lib/categorize'
import { findMatch } from '@/lib/reconcile'
import { catIndex, catLabel, invoiceMonthFor } from '@/lib/finance'
import { diffDays, fmtDate, norm, uid } from '@/lib/format'
import type { Tx } from '@/lib/types'

async function readText(file: File) {
  const buf = await file.arrayBuffer()
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1252').decode(buf) }
}

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, create, updateTx } = useData()
  const [rows, setRows] = useState<(ImportRow & { cat: string | null; dup: boolean; confirms?: string })[]>([])
  const [kind, setKind] = useState<'csv' | 'ofx' | 'tabgasto' | null>(null)
  const [text, setText] = useState('')
  const [positiveIs, setPositiveIs] = useState<'auto' | 'receita' | 'despesa'>('auto')
  const [dest, setDest] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const sources = [
    ...data.accounts.filter((a) => !a.archived).map((a) => ({ v: `a:${a.id}`, l: a.name })),
    ...data.cards.filter((c) => !c.archived).map((c) => ({ v: `c:${c.id}`, l: `Fatura do cartão · ${c.name}` })),
  ]
  const destValue = dest || sources[0]?.v || ''

  const analyse = (k: typeof kind, txt: string, pos = positiveIs, d = destValue) => {
    const res = k === 'ofx' ? rowsFromOFX(txt) : k === 'tabgasto' ? rowsFromTabgasto(txt) : rowsFromCSV(txt, d.startsWith('c:') && pos === 'auto' ? 'despesa' : pos)
    setMsg(res.error ?? (res.skipped ? `${res.skipped} linhas sem data ou valor foram ignoradas.` : ''))
    const hashes = new Set(data.transactions.map((x) => x.import_hash).filter(Boolean))
    const byCatName = (name?: string) => {
      if (!name) return null
      const n = norm(name)
      return data.categories.find((c) => norm(c.name) === n)?.id ?? null
    }
    const destId = d.slice(2), destCard = d.startsWith('c:')
    const taken = new Set<string>()
    setRows(res.rows.map((r) => {
      if (hashes.has(r.hash)) return { ...r, cat: null, dup: true, include: false }
      // já registrada por outra fonte (notificação, atalho, você)? o extrato CONFIRMA em vez de duplicar
      const m = findMatch({ type: r.type, amount: r.amount, date: r.date, description: r.description, account_id: destCard ? null : destId, card_id: destCard ? destId : null, source: 'importacao' }, data.transactions.filter((x) => !taken.has(x.id)), 3)
      if (m && m.source !== 'importacao' && m.confirmed_by !== 'extrato') { taken.add(m.id); return { ...r, cat: m.category_id, dup: false, confirms: m.id, include: true } }
      const dup = !!m || data.transactions.some((x) => x.type === r.type && Math.abs(x.amount - r.amount) < 0.01 && Math.abs(diffDays(x.date, r.date)) <= 1 && norm(x.description).split(' ')[0] === norm(r.description).split(' ')[0])
      return { ...r, cat: byCatName(r.categoryName) ?? suggestCategory(r.description, r.type, data), dup, include: !dup }
    }))
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    const txt = await readText(f)
    const k = /\.ofx$/i.test(f.name) || /<OFX>/i.test(txt) ? 'ofx' : /\.json$/i.test(f.name) ? 'tabgasto' : 'csv'
    setKind(k); setText(txt)
    analyse(k, txt)
  }

  const selected = rows.filter((r) => r.include)
  const doImport = async () => {
    if (!selected.length) return
    setBusy(true)
    try {
      const isCard = destValue.startsWith('c:')
      const id = destValue.slice(2)
      const card = isCard ? data.cards.find((c) => c.id === id)! : null
      const confirm = selected.filter((r) => r.confirms)
      for (const r of confirm) {
        const x = data.transactions.find((t) => t.id === r.confirms)
        await updateTx(r.confirms!, { confirmed_by: 'extrato', import_hash: r.hash, ...(x && x.status !== 'pago' ? { status: 'pago' as const, date: r.date } : {}) })
      }
      const txs: Partial<Tx>[] = selected.filter((r) => !r.confirms).map((r) => ({
        id: uid(), type: r.type, description: r.description.slice(0, 140), amount: Math.round(r.amount * 100) / 100, date: r.date,
        category_id: r.cat, account_id: card ? null : id, card_id: card ? card.id : null, invoice_month: card ? invoiceMonthFor(card, r.date) : null,
        payment_method: card ? 'credito' : null, status: card || r.paid ? 'pago' : 'pendente', recurrence: 'nenhuma', import_hash: r.hash,
        source: 'importacao', confirmed_by: 'extrato', needs_review: !r.cat, review_reason: r.cat ? null : 'Categoria desconhecida',
      }))
      if (txs.length) await create('transactions', txs)
      toast.success(`${txs.length} ${txs.length === 1 ? 'movimentação importada' : 'movimentações importadas'}${confirm.length ? ` e ${confirm.length} confirmadas (já estavam no extrato, não duplicaram)` : ''}.`)
      setRows([]); setKind(null); onClose()
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar extrato</DialogTitle>
          <DialogDescription>CSV ou OFX do banco, fatura do cartão em CSV, ou o backup do tabgasto (.json). Você revisa tudo antes de salvar.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Arquivo">
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 text-sm text-muted-foreground hover:bg-muted">
              <FileUp className="size-4" /> Escolher arquivo
              <input type="file" accept=".csv,.ofx,.txt,.json,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
          </Field>
          <Field label="Lançar em">
            <NSelect value={destValue} onChange={(e) => { setDest(e.target.value); if (kind && text) analyse(kind, text, positiveIs, e.target.value) }}>
              {!sources.length && <option value="">Cadastre uma conta primeiro</option>}
              {sources.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </NSelect>
          </Field>
          {kind === 'csv' && (
            <Field label="Valores positivos são" className="sm:col-span-2" hint="Em faturas de cartão, os gastos costumam vir positivos.">
              <NSelect value={positiveIs} onChange={(e) => { const v = e.target.value as typeof positiveIs; setPositiveIs(v); analyse(kind, text, v) }}>
                <option value="auto">Detectar automaticamente</option>
                <option value="receita">Receitas (extrato de conta)</option>
                <option value="despesa">Despesas (fatura de cartão)</option>
              </NSelect>
            </Field>
          )}
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
        {rows.length > 0 && (
          <>
            <div className="max-h-80 overflow-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="w-8 p-2"></th><th className="p-2 text-left">Data</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-left">Categoria</th><th className="p-2 text-right">Valor</th></tr></thead>
                <tbody>
                  {rows.slice(0, 300).map((r, i) => (
                    <tr key={i} className={`border-t ${r.include ? '' : 'opacity-50'}`}>
                      <td className="p-2"><input type="checkbox" checked={r.include} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} aria-label="Importar esta linha" /></td>
                      <td className="tnum p-2 whitespace-nowrap">{fmtDate(r.date)}</td>
                      <td className="p-2">{r.description}{r.dup && <span className="ml-2 rounded bg-warning/20 px-1.5 text-xs text-warning-ink">já existe?</span>}{r.confirms && <span className="ml-2 rounded bg-accent px-1.5 text-xs text-accent-foreground">já registrada · vai confirmar</span>}</td>
                      <td className="p-2 text-muted-foreground">{catLabel(r.cat, idx)}</td>
                      <td className="p-2 text-right"><Money value={r.type === 'receita' ? r.amount : -r.amount} tone={r.type === 'receita' ? 'pos' : undefined} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{selected.length} de {rows.length} selecionadas · {rows.filter((r) => r.dup).length} possíveis duplicadas desmarcadas</span>
              <Button onClick={doImport} disabled={busy || !selected.length || !destValue}>Importar {selected.length}</Button>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">
          Integração automática com bancos (Open Finance) ainda não está ativa: depende de contratar um provedor autorizado (como Pluggy ou Belvo) e configurar credenciais no servidor.
        </p>
      </DialogContent>
    </Dialog>
  )
}
