import { useMemo, useState } from 'react'
import { ArrowLeftRight, Check, CircleCheck, Copy, Link2, Sparkles, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { fail, useData } from '@/lib/store'
import { reviewItems, REVIEW_LABEL, type ReviewItem } from '@/lib/review'
import { catIndex, catLabel } from '@/lib/finance'
import { fmtDate } from '@/lib/format'
import { EmptyState, Flow, NSelect, PageHeader } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { TxDetails } from '@/components/TxDetails'
import { useRuleOffer } from '@/components/rules'
import { txDir } from '@/lib/txlabels'
import { cn } from '@/lib/utils'

export function Attention() {
  const { data, updateTx, removeTx, restoreTx, saveProfile, addTx } = useData()
  const offerRule = useRuleOffer()
  const items = useMemo(() => reviewItems(data), [data])
  const idx = useMemo(() => catIndex(data.categories), [data.categories])
  const [details, setDetails] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try { await fn(); toast.success(ok) } catch (e) { fail(e) } finally { setBusy(null) }
  }
  const ignore = (i: ReviewItem) => run(i.key, () => saveProfile({ settings: { ...data.profile.settings, reviewIgnored: [...(data.profile.settings.reviewIgnored ?? []), i.key].slice(-500) } }), 'Ok, não vou perguntar de novo.')
  const setCategory = (i: ReviewItem, categoryId: string) => run(i.key, async () => { await updateTx(i.tx.id, { category_id: categoryId, needs_review: false, review_reason: null }); offerRule(i.tx, categoryId) }, 'Categoria salva.')
  const okReviewed = (i: ReviewItem) => run(i.key, () => updateTx(i.tx.id, { needs_review: false, review_reason: null }), 'Revisada.')
  const deleteOne = (i: ReviewItem, tx = i.tx) => run(i.key, async () => {
    const rows = await removeTx([tx.id])
    toast('Excluída.', { action: { label: 'Desfazer', onClick: () => restoreTx(rows).catch(fail) } })
  }, 'Pronto.')
  /** Conta a pagar + pagamento encontrado: a conta vira paga com os dados reais e o lançamento repetido sai. */
  const reconcileBill = (i: ReviewItem) => run(i.key, async () => {
    const p = i.other!
    const removed = await removeTx([p.id]) // sai primeiro: a conta herda a marca do extrato (evita reimportar)
    try {
      await updateTx(i.tx.id, { status: 'pago', amount: p.amount, date: p.date, time: p.time ?? null, account_id: p.account_id ?? i.tx.account_id, payment_method: p.payment_method ?? i.tx.payment_method,
        confirmed_by: p.source === 'importacao' ? 'extrato' : 'manual', needs_review: false, import_hash: p.import_hash ?? i.tx.import_hash, external_id: p.external_id ?? i.tx.external_id ?? null })
    } catch (e) { await restoreTx(removed); throw e }
  }, 'Conta marcada como paga. Nada foi contado duas vezes.')
  /** Saída + entrada entre contas próprias viram uma transferência (não é gasto nem ganho). */
  const toTransfer = (i: ReviewItem) => run(i.key, async () => {
    const o = i.tx, n = i.other!
    await addTx({ type: 'transferencia', description: 'Transferência entre minhas contas', amount: o.amount, date: o.date, category_id: null, account_id: o.account_id, to_account_id: n.account_id, card_id: null, payment_method: 'transferencia', status: 'pago', installments: 1, recurrence: 'nenhuma', time: o.time ?? null, source: o.source })
    await removeTx([o.id, n.id])
  }, 'Virou transferência entre suas contas.')

  const Line = ({ x }: { x: ReviewItem['tx'] }) => (
    <button onClick={() => setDetails(x.id)} className="flex w-full items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-left text-sm hover:bg-muted">
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.description}</span><span className="text-xs text-muted-foreground">{fmtDate(x.date)}{x.time ? ` às ${x.time.slice(0, 5)}` : ''} · {catLabel(x.category_id, idx)}</span></span>
      <Flow value={x.amount} dir={txDir(x)} className="font-semibold" />
    </button>
  )

  return (
    <>
      <PageHeader title="Precisa da sua atenção" subtitle="Só aparece aqui o que precisa de uma decisão sua. O resto o FINORA resolve sozinho." />
      {!items.length ? (
        <EmptyState icon={CircleCheck} title="Tudo certo por aqui" text="Nenhuma movimentação precisa de revisão agora. Quando algo fugir do normal, aparece aqui." />
      ) : (
        <ul className="grid gap-3">
          {items.map((i) => (
            <li key={i.key} className={cn('rounded-2xl border bg-card p-4', busy === i.key && 'opacity-60')}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', i.kind === 'atrasada' || i.kind === 'duplicada' ? 'bg-destructive/10 text-negative' : 'bg-warning/20 text-warning-ink')}>{REVIEW_LABEL[i.kind]}</span>
                <button onClick={() => ignore(i)} className="text-xs text-muted-foreground hover:text-foreground" title="Não perguntar de novo"><X className="inline size-3.5" /> Ignorar</button>
              </div>
              <p className="mb-2 text-sm text-muted-foreground">{i.text}</p>
              <div className="grid gap-1.5">
                <Line x={i.tx} />
                {i.other && <><p className="text-center text-xs text-muted-foreground">{i.kind === 'transferencia' ? '↓ entrou em outra conta sua' : i.kind === 'conciliar' ? '↕ pagamento encontrado' : '↕ parecida com'}</p><Line x={i.other} /></>}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {(i.kind === 'revisar' || i.kind === 'sem_categoria') && (
                  <>
                    {i.suggestion && <Button size="sm" onClick={() => setCategory(i, i.suggestion!)}><Sparkles /> Usar “{catLabel(i.suggestion, idx)}”</Button>}
                    <NSelect defaultValue="" onChange={(e) => e.target.value && setCategory(i, e.target.value)} className="h-8 w-auto max-w-full text-sm" aria-label="Escolher categoria">
                      <option value="">{i.suggestion ? 'Outra categoria…' : 'Escolher categoria…'}</option>
                      {data.categories.filter((c) => !c.parent_id && (i.tx.type === 'receita' ? c.kind === 'receita' : c.kind !== 'receita')).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((r) => [
                        <option key={r.id} value={r.id}>{r.name}</option>,
                        ...data.categories.filter((c) => c.parent_id === r.id).map((c) => <option key={c.id} value={c.id}>{`${r.name} › ${c.name}`}</option>),
                      ])}
                    </NSelect>
                    {i.kind === 'revisar' && i.tx.category_id && <Button size="sm" variant="outline" onClick={() => okReviewed(i)}><Check /> Está certo</Button>}
                    {i.kind === 'revisar' && <Button size="sm" variant="ghost" className="text-negative" onClick={() => deleteOne(i)}><Trash2 /> Não aconteceu</Button>}
                  </>
                )}
                {i.kind === 'duplicada' && (
                  <>
                    <Button size="sm" onClick={() => deleteOne(i, i.tx)}><Trash2 /> Apagar a repetida</Button>
                    <Button size="sm" variant="outline" onClick={() => run(i.key, () => saveProfile({ settings: { ...data.profile.settings, ignoredDuplicates: [...(data.profile.settings.ignoredDuplicates ?? []), [i.tx.id, i.other!.id].sort().join(':')] } }), 'Ok, são duas movimentações diferentes.')}><Copy /> São diferentes</Button>
                  </>
                )}
                {i.kind === 'conciliar' && <Button size="sm" onClick={() => reconcileBill(i)}><Link2 /> Sim, é esta conta</Button>}
                {i.kind === 'transferencia' && <Button size="sm" onClick={() => toTransfer(i)}><ArrowLeftRight /> Sim, é transferência</Button>}
                {i.kind === 'atrasada' && (
                  <>
                    <Button size="sm" onClick={() => run(i.key, () => updateTx(i.tx.id, { status: 'pago' }), 'Marcada como paga.')}><Check /> Já paguei</Button>
                    <Button size="sm" variant="outline" onClick={() => setDetails(i.tx.id)}>Mudar a data</Button>
                  </>
                )}
                {i.kind === 'incomum' && <Button size="sm" variant="outline" onClick={() => ignore(i)}><Check /> Está certo</Button>}
                {(i.kind === 'conciliar' || i.kind === 'transferencia') && <Button size="sm" variant="ghost" onClick={() => ignore(i)}>Não</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <TxDetails txId={details} onClose={() => setDetails(null)} />
    </>
  )
}
