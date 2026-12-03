import { toast } from 'sonner'
import type { Invoice } from '@/lib/finance'
import type { Tx } from '@/lib/types'
import { brl, today } from '@/lib/format'
import { fail, useStore } from '@/lib/store'
import { paidPatch } from '@/lib/txbuild'

/** Ações comuns: pagar fatura, marcar como pago. */
export function useActions() {
  const { data, addTx, updateTx, removeTx } = useStore()
  const payInvoice = async (inv: Invoice, accountId?: string | null, amount?: number) => {
    const acc = accountId ?? inv.card.pay_account_id ?? data?.accounts.find((a) => !a.archived && a.kind !== 'investimento')?.id
    if (!acc) { toast.error('Cadastre uma conta para pagar a fatura.'); return }
    const value = amount ?? inv.remaining
    try {
      const created = await addTx({
        type: 'pagamento_fatura', description: `Pagamento fatura ${inv.card.name}`, amount: value, date: today(),
        category_id: null, account_id: acc, card_id: inv.card.id, payment_method: 'pix', status: 'pago', installments: 1,
        recurrence: 'nenhuma', invoice_month: inv.month,
      })
      toast.success(`Fatura paga: ${brl(value)}. Não conta como despesa de novo.`, { action: { label: 'Desfazer', onClick: () => removeTx(created.map((c) => c.id)).catch(fail) } })
    } catch (e) { fail(e) }
  }
  const markPaid = async (tx: Tx) => {
    try {
      await updateTx(tx.id, paidPatch(tx, data?.cards ?? []))
      toast.success(`${tx.type === 'receita' ? 'Recebido' : 'Pago'}: ${tx.description}.`, { action: { label: 'Desfazer', onClick: () => updateTx(tx.id, { status: tx.status, date: tx.date, invoice_month: tx.invoice_month }).catch(fail) } })
    } catch (e) { fail(e) }
  }
  return { payInvoice, markPaid }
}
