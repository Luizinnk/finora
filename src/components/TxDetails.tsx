// Detalhes de uma movimentação: todos os campos, comprovante, histórico de alterações e ações.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, FileUp, History, Paperclip, Pencil, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Flow } from '@/components/bits'
import { fail, useStore } from '@/lib/store'
import { supabase } from '@/lib/supabase'
import { catIndex, catLabel, invoiceDates } from '@/lib/finance'
import { brl, fmtDate } from '@/lib/format'
import { PAY_LABEL, SOURCE_LABEL, type Tx } from '@/lib/types'
import { useTxDialog } from '@/components/TxDialog'
import { useActions } from '@/components/actions'
import { cardLabel, kindLabel, statusLabel, txDir } from '@/lib/txlabels'

interface HistRow { id: number; action: 'criou' | 'alterou' | 'excluiu'; old_row: Record<string, unknown> | null; new_row: Record<string, unknown> | null; at: string }
const FIELD: Record<string, string> = {
  description: 'descrição', amount: 'valor', date: 'data', time: 'horário', category_id: 'categoria', account_id: 'conta', card_id: 'cartão',
  status: 'situação', notes: 'observações', payment_method: 'forma de pagamento', receipt_path: 'comprovante', needs_review: 'revisão', confirmed_by: 'confirmação', type: 'tipo',
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{children}</dd></div>
}

export function TxDetails({ txId, onClose }: { txId: string | null; onClose: () => void }) {
  const { data, mode, updateTx, removeTx, restoreTx } = useStore()
  const { openTx } = useTxDialog()
  const { markPaid } = useActions()
  const [hist, setHist] = useState<HistRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const x = txId ? data?.transactions.find((t) => t.id === txId) ?? null : null
  const idx = useMemo(() => catIndex(data?.categories ?? []), [data?.categories])

  useEffect(() => {
    setHist(null)
    if (!txId || mode !== 'real') return
    supabase.from('transaction_history').select('id, action, old_row, new_row, at').eq('tx_id', txId).order('at', { ascending: false }).limit(30)
      .then(({ data: rows }) => setHist((rows as HistRow[]) ?? []))
  }, [txId, mode, x?.description, x?.amount, x?.category_id, x?.status, x?.receipt_path])

  if (!data) return null
  const name = (k: string, v: unknown) => {
    if (v == null || v === '') return '—'
    if (k === 'category_id') return catLabel(String(v), idx)
    if (k === 'account_id') return data.accounts.find((a) => a.id === v)?.name ?? '—'
    if (k === 'card_id') return data.cards.find((c) => c.id === v)?.name ?? '—'
    if (k === 'amount') return brl(Number(v))
    if (k === 'date') return fmtDate(String(v))
    if (k === 'needs_review') return v ? 'sim' : 'não'
    if (k === 'receipt_path') return 'arquivo'
    return String(v)
  }

  const upload = async (file: File) => {
    if (!x) return
    if (file.size > 5 * 1024 * 1024) return toast.error('Arquivo muito grande (máximo 5 MB).')
    setBusy(true)
    try {
      const { data: s } = await supabase.auth.getSession()
      const uid = s.session?.user.id
      if (!uid) throw new Error('Entre de novo para enviar comprovantes.')
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
      const path = `${uid}/${x.id}-${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('comprovantes').upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (error) throw new Error(error.message)
      if (x.receipt_path) await supabase.storage.from('comprovantes').remove([x.receipt_path])
      await updateTx(x.id, { receipt_path: path })
      toast.success('Comprovante guardado.')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const view = async () => {
    if (!x?.receipt_path) return
    const { data: u, error } = await supabase.storage.from('comprovantes').createSignedUrl(x.receipt_path, 120)
    if (error || !u) return toast.error('Não foi possível abrir o comprovante.')
    window.open(u.signedUrl, '_blank', 'noopener')
  }
  const dropReceipt = async () => {
    if (!x?.receipt_path || !confirm('Apagar o comprovante?')) return
    await supabase.storage.from('comprovantes').remove([x.receipt_path])
    await updateTx(x.id, { receipt_path: null }).catch(fail)
  }
  const del = async () => {
    if (!x) return
    onClose()
    try {
      const rows = await removeTx([x.id])
      toast.success('Movimentação excluída.', { action: { label: 'Desfazer', onClick: () => restoreTx(rows).catch(fail) } })
    } catch (e) { fail(e) }
  }

  const due = x?.card_id && x.invoice_month ? (() => { const c = data.cards.find((cc) => cc.id === x.card_id); return c ? invoiceDates(c, x.invoice_month!).due : null })() : x && x.status !== 'pago' ? x.date : null

  return (
    <Sheet open={!!x} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto p-5 sm:max-w-md">
        {x && (
          <>
            <SheetHeader className="px-0">
              <SheetTitle className="pr-6 text-lg leading-snug">{x.description}</SheetTitle>
            </SheetHeader>
            <Flow value={x.amount} dir={txDir(x)} className="text-3xl font-semibold" />
            <p className="mt-1 text-sm text-muted-foreground">{kindLabel(x, idx)} · {statusLabel(x)}</p>
            {x.needs_review && <p className="mt-3 rounded-lg bg-warning/15 p-3 text-sm text-warning-ink">{x.review_reason || 'Precisa da sua revisão.'}</p>}

            <dl className="mt-4">
              <Row k="Data">{fmtDate(x.date)}{x.time ? ` às ${x.time.slice(0, 5)}` : ''}</Row>
              {x.type !== 'transferencia' && x.type !== 'pagamento_fatura' && <Row k="Categoria">{catLabel(x.category_id, idx)}</Row>}
              <Row k={x.type === 'transferencia' ? 'De → para' : 'Banco ou carteira'}>
                {x.type === 'transferencia' ? `${data.accounts.find((a) => a.id === x.account_id)?.name ?? '—'} → ${data.accounts.find((a) => a.id === x.to_account_id)?.name ?? '—'}`
                  : x.card_id ? cardLabel(data.cards.find((c) => c.id === x.card_id)?.name) : data.accounts.find((a) => a.id === x.account_id)?.name ?? 'Não informado'}
              </Row>
              {x.payment_method && <Row k="Forma de pagamento">{PAY_LABEL[x.payment_method]}</Row>}
              {x.installment_total && <Row k="Parcelamento">{x.installment_no} de {x.installment_total}</Row>}
              {due && <Row k="Vencimento">{fmtDate(due)}</Row>}
              {x.recurrence !== 'nenhuma' && <Row k="Repete">{{ semanal: 'toda semana', mensal: 'todo mês', anual: 'todo ano' }[x.recurrence as 'mensal']}</Row>}
              <Row k="Origem">{SOURCE_LABEL[x.source ?? 'manual']}{x.confirmed_by === 'extrato' ? ' · confirmada pelo extrato' : ''}</Row>
              {x.notes && <Row k="Observações"><span className="whitespace-pre-wrap">{x.notes}</span></Row>}
            </dl>

            <div className="mt-4 rounded-xl border p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Paperclip className="size-4" /> Comprovante</p>
              {mode !== 'real' ? <p className="text-xs text-muted-foreground">Disponível com a sua conta (fora da demonstração).</p>
                : x.receipt_path ? (
                  <div className="flex gap-2"><Button size="sm" variant="outline" onClick={view}>Ver comprovante</Button><Button size="sm" variant="ghost" onClick={dropReceipt}><X /> Remover</Button></div>
                ) : (
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted">
                    <FileUp className="size-4" /> {busy ? 'Enviando…' : 'Anexar foto ou PDF'}
                    <input type="file" accept="image/*,application/pdf" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
                  </label>
                )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {x.status !== 'pago' && (x.type === 'despesa' || x.type === 'receita') && <Button onClick={() => { markPaid(x); onClose() }}><Check /> {x.type === 'receita' ? 'Recebi' : 'Paguei'}</Button>}
              {x.needs_review && <Button variant="outline" onClick={() => updateTx(x.id, { needs_review: false, review_reason: null }).then(() => toast.success('Revisada.')).catch(fail)}><Check /> Está certo</Button>}
              <Button variant="outline" onClick={() => { onClose(); openTx({ id: x.id }) }}><Pencil /> Editar</Button>
              <Button variant="ghost" className="text-negative" onClick={del}><Trash2 /> Excluir</Button>
            </div>

            {mode === 'real' && (
              <div className="mt-6">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><History className="size-4" /> Histórico de alterações</p>
                {!hist ? <p className="text-xs text-muted-foreground">Carregando…</p> : !hist.length ? <p className="text-xs text-muted-foreground">Sem registros.</p> : (
                  <ol className="grid gap-2 text-xs">
                    {hist.map((h) => (
                      <li key={h.id} className="rounded-lg bg-muted/50 p-2">
                        <p className="font-medium">{new Date(h.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {h.action === 'criou' ? 'Criada' : h.action === 'alterou' ? 'Alterada' : 'Excluída'}</p>
                        {h.action === 'alterou' && h.new_row && Object.keys(h.new_row).filter((k) => FIELD[k]).map((k) => (
                          <p key={k} className="text-muted-foreground">{FIELD[k]}: {name(k, h.old_row?.[k])} → <span className="text-foreground">{name(k, h.new_row?.[k])}</span></p>
                        ))}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

export type { Tx }
