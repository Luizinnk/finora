import { Link } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { ArrowLeftRight, Banknote, CreditCard, Landmark, Pencil, Plus, Smartphone, TrendingUp, Wallet, Zap, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { averages, balances, cardSummary, invoiceDates, invoiceMonthFor, type Invoice } from '@/lib/finance'
import { addMonths, brl, fmtDate, fmtMonthShort, parseMoney, pct, today } from '@/lib/format'
import { ACCOUNT_KIND_LABEL, type Account, type AccountKind, type Card } from '@/lib/types'
import { Bar, EmptyState, Field, Money, NSelect, PageHeader, Panel, Seg } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTxDialog } from '@/components/TxDialog'
import { useActions } from '@/components/actions'

const KIND_ICON: Record<AccountKind, typeof Landmark> = { corrente: Landmark, poupanca: Wallet, carteira_digital: Smartphone, dinheiro: Banknote, investimento: TrendingUp }

function AccountDialog({ acc, onClose }: { acc: Partial<Account> | null; onClose: () => void }) {
  const { create, update, remove } = useData()
  const [name, setName] = useState(acc?.name ?? '')
  const [kind, setKind] = useState<AccountKind>(acc?.kind ?? 'corrente')
  const [scope, setScope] = useState<'pessoal' | 'profissional'>(acc?.scope ?? 'pessoal')
  const [opening, setOpening] = useState(acc?.opening_balance != null ? String(acc.opening_balance).replace('.', ',') : '')
  const save = async () => {
    if (!name.trim()) return toast.error('Dê um nome para a conta.')
    const row = { name: name.trim(), kind, scope, opening_balance: parseMoney(opening) || 0 }
    try {
      if (acc?.id) await update('accounts', acc.id, row); else await create('accounts', [row])
      toast.success('Conta salva.'); onClose()
    } catch (e) { fail(e) }
  }
  const archive = async () => { try { await update('accounts', acc!.id!, { archived: !acc!.archived }); onClose() } catch (e) { fail(e) } }
  const del = async () => {
    if (!confirm('Excluir esta conta? As movimentações continuam, mas ficam sem conta. Para guardar o histórico, prefira arquivar.')) return
    try { await remove('accounts', [acc!.id!]); onClose() } catch (e) { fail(e) }
  }
  return (
    <Dialog open={!!acc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{acc?.id ? 'Editar conta' : 'Nova conta'}</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank, Carteira, XP" autoFocus maxLength={60} /></Field>
          <Field label="Tipo"><NSelect value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>{(Object.keys(ACCOUNT_KIND_LABEL) as AccountKind[]).map((k) => <option key={k} value={k}>{ACCOUNT_KIND_LABEL[k]}</option>)}</NSelect></Field>
          <Field label="Uso"><Seg value={scope} onChange={setScope} options={[{ value: 'pessoal', label: 'Pessoal' }, { value: 'profissional', label: 'Profissional' }]} /></Field>
          <Field label="Saldo inicial (R$)" hint="O saldo antes das movimentações registradas no FINORA."><Input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} className="tnum" /></Field>
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-1">{acc?.id && <><Button type="button" variant="ghost" onClick={archive}>{acc.archived ? 'Reativar' : 'Arquivar'}</Button><Button type="button" variant="ghost" className="text-negative" onClick={del}>Excluir</Button></>}</div>
            <Button type="submit">Salvar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CardDialog({ card, onClose }: { card: Partial<Card> | null; onClose: () => void }) {
  const { data, create, update, remove } = useData()
  const [name, setName] = useState(card?.name ?? '')
  const [limit, setLimit] = useState(card?.limit_amount ? String(card.limit_amount).replace('.', ',') : '')
  const [closing, setClosing] = useState(String(card?.closing_day ?? 3))
  const [due, setDue] = useState(String(card?.due_day ?? 10))
  const [pay, setPay] = useState(card?.pay_account_id ?? data.accounts.find((a) => a.kind !== 'investimento')?.id ?? '')
  const save = async () => {
    if (!name.trim()) return toast.error('Dê um nome para o cartão.')
    if (!(+closing >= 1 && +closing <= 31 && +due >= 1 && +due <= 31)) return toast.error('Fechamento e vencimento devem ser dias entre 1 e 31.')
    const row = { name: name.trim(), limit_amount: parseMoney(limit) || 0, closing_day: +closing, due_day: +due, pay_account_id: pay || null }
    try { if (card?.id) await update('cards', card.id, row); else await create('cards', [row]); toast.success('Cartão salvo.'); onClose() } catch (e) { fail(e) }
  }
  const del = async () => {
    if (!confirm('Excluir este cartão? As compras continuam como despesas, mas sem cartão.')) return
    try { await remove('cards', [card!.id!]); onClose() } catch (e) { fail(e) }
  }
  return (
    <Dialog open={!!card} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{card?.id ? 'Editar cartão' : 'Novo cartão'}</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank, Itaú Visa" autoFocus maxLength={60} /></Field>
          <Field label="Limite total (R$)"><Input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} className="tnum" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dia do fechamento"><Input type="number" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} /></Field>
            <Field label="Dia do vencimento"><Input type="number" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          </div>
          <Field label="Pagar a fatura com"><NSelect value={pay} onChange={(e) => setPay(e.target.value)}><option value="">Escolher na hora</option>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NSelect></Field>
          <div className="flex justify-between gap-2">{card?.id ? <Button type="button" variant="ghost" className="text-negative" onClick={del}>Excluir</Button> : <span />}<Button type="submit">Salvar</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PayDialog({ inv, onClose }: { inv: Invoice | null; onClose: () => void }) {
  const { data } = useData()
  const { payInvoice } = useActions()
  const [acc, setAcc] = useState(inv?.card.pay_account_id ?? data.accounts.find((a) => a.kind !== 'investimento')?.id ?? '')
  const [value, setValue] = useState(inv ? String(inv.remaining).replace('.', ',') : '')
  if (!inv) return null
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pagar fatura · {inv.card.name}</DialogTitle>
          <DialogDescription>Vence em {fmtDate(inv.due)}. O pagamento sai da conta e abate a fatura; as compras já contaram como despesa, então nada é contado duas vezes.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Pagar com"><NSelect value={acc} onChange={(e) => setAcc(e.target.value)}>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NSelect></Field>
          <Field label="Valor (R$)" hint={`Total da fatura: ${brl(inv.total)} · já pago: ${brl(inv.paid)}`}><Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="tnum" /></Field>
          <div className="flex justify-end"><Button onClick={async () => { const v = parseMoney(value); if (!(v > 0)) return toast.error('Valor inválido.'); await payInvoice(inv, acc, v); onClose() }}>Confirmar pagamento</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Simulator({ card }: { card: Card }) {
  const { data } = useData()
  const [value, setValue] = useState('')
  const [n, setN] = useState('10')
  const v = parseMoney(value), k = Math.max(1, Math.min(48, +n || 1))
  const cs = cardSummary(card, data.transactions)
  const income = averages(data).income || data.profile.monthly_income
  if (!(v > 0)) return (
    <div className="grid grid-cols-[1fr_90px] gap-2">
      <Input inputMode="decimal" placeholder="Simular compra: valor R$" value={value} onChange={(e) => setValue(e.target.value)} className="tnum" aria-label="Valor da compra" />
      <Input type="number" min={1} max={48} value={n} onChange={(e) => setN(e.target.value)} aria-label="Parcelas" />
    </div>
  )
  const parcel = v / k
  const first = invoiceMonthFor(card, today())
  const months = Array.from({ length: Math.min(k, 6) }, (_, i) => addMonths(first, i))
  const existing = (m: string) => cs.invoices.find((i) => i.month === m)?.total ?? 0
  const fits = cs.available >= v
  return (
    <div className="grid gap-3 text-sm">
      <div className="grid grid-cols-[1fr_90px] gap-2">
        <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="tnum" aria-label="Valor da compra" />
        <Input type="number" min={1} max={48} value={n} onChange={(e) => setN(e.target.value)} aria-label="Parcelas" />
      </div>
      <p><b>{k}x de {brl(parcel)}</b>. {fits ? `Limite disponível depois: ${brl(cs.available - v)}.` : <span className="text-negative">Ultrapassa o limite disponível em {brl(v - cs.available)}.</span>}</p>
      <ul className="grid gap-1">
        {months.map((m) => <li key={m} className="flex justify-between text-muted-foreground"><span>Fatura de {fmtMonthShort(m)}</span><span className="tnum">{brl(existing(m))} → <b className="text-foreground">{brl(existing(m) + parcel)}</b></span></li>)}
      </ul>
      {income > 0 && <p className="text-xs text-muted-foreground">A parcela compromete {pct(parcel / income)} da sua renda mensal.</p>}
    </div>
  )
}

export function Accounts() {
  const { data } = useData()
  const { openTx } = useTxDialog()
  const [acc, setAcc] = useState<Partial<Account> | null>(null)
  const [card, setCard] = useState<Partial<Card> | null>(null)
  const [pay, setPay] = useState<Invoice | null>(null)
  const b = useMemo(() => balances(data), [data])
  const t = today()
  const groups = (['pessoal', 'profissional'] as const).map((scope) => ({ scope, list: data.accounts.filter((a) => a.scope === scope) })).filter((g) => g.list.length)

  return (
    <>
      <PageHeader title="Minhas contas" subtitle="Bancos, carteiras, dinheiro e cartões: onde está o seu dinheiro e quanto você deve nos cartões."
        actions={<><Button variant="outline" onClick={() => openTx({ type: 'transferencia' })}><ArrowLeftRight /> Transferir</Button><Button onClick={() => setAcc({})}><Plus /> Conta</Button><Button variant="outline" onClick={() => setCard({})}><CreditCard /> Cartão</Button></>} />
      <Link to="/automacoes" className="mb-4 flex items-center gap-3 rounded-2xl border bg-card p-4 text-sm transition hover:border-primary/40">
        <Zap className="size-5 shrink-0 text-primary" />
        <span className="flex-1"><b>Registro automático e bancos conectados</b><span className="block text-muted-foreground">Movimentações entrando sozinhas pelo celular. Veja o status, pause ou ligue.</span></span>
        <ArrowRight className="size-4 text-muted-foreground" />
      </Link>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Disponível nas contas</p><Money value={b.available} className="text-xl font-semibold" /></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Investido</p><Money value={b.invested} className="text-xl font-semibold" /></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Em aberto nos cartões</p><Money value={b.cardDebt} className="text-xl font-semibold" /></div>
      </div>

      {!data.accounts.length ? <EmptyState icon={Landmark} title="Nenhuma conta ainda" text="Cadastre contas bancárias, carteiras digitais, dinheiro físico e investimentos." action={<Button onClick={() => setAcc({})}><Plus /> Cadastrar conta</Button>} /> : groups.map((g) => (
        <Panel key={g.scope} title={g.scope === 'pessoal' ? 'Contas pessoais' : 'Contas profissionais'} className="mb-4">
          <ul className="divide-y">
            {g.list.map((a) => {
              const Icon = KIND_ICON[a.kind]
              return (
                <li key={a.id} className={`flex items-center gap-3 py-3 ${a.archived ? 'opacity-50' : ''}`}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted"><Icon className="size-4" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.name}{a.archived && ' (arquivada)'}</p><p className="text-xs text-muted-foreground">{ACCOUNT_KIND_LABEL[a.kind]}</p></div>
                  <Money value={b.byAccount.get(a.id) ?? 0} tone={(b.byAccount.get(a.id) ?? 0) < 0 ? 'neg' : undefined} className="font-semibold" />
                  <Button variant="ghost" size="icon-sm" onClick={() => setAcc(a)} aria-label={`Editar ${a.name}`}><Pencil /></Button>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Transferências entre suas contas não contam como receita nem despesa.</p>
        </Panel>
      ))}

      <h2 className="mt-8 mb-3 text-lg font-semibold">Cartões de crédito</h2>
      {!data.cards.length && <EmptyState icon={CreditCard} title="Nenhum cartão" text="Com fechamento e vencimento, o FINORA monta as faturas, mostra o limite disponível e as parcelas futuras." action={<Button onClick={() => setCard({})}><Plus /> Cadastrar cartão</Button>} />}
      <div className="grid gap-4 lg:grid-cols-2">
        {data.cards.map((c) => {
          const cs = cardSummary(c, data.transactions, t)
          const history = cs.invoices.filter((i) => i.status === 'paga').slice(-4).reverse()
          return (
            <Panel key={c.id} title={<span className="flex items-center gap-2"><CreditCard className="size-4" /> {c.name}</span>} action={<Button variant="ghost" size="icon-sm" onClick={() => setCard(c)} aria-label="Editar cartão"><Pencil /></Button>}>
              <div className="mb-1 flex justify-between text-sm"><span className="text-muted-foreground">Limite usado</span><span><Money value={cs.outstanding} /> de <Money value={c.limit_amount} /></span></div>
              <Bar value={cs.usedPct} tone={cs.usedPct > 0.85 ? 'bad' : cs.usedPct > 0.6 ? 'warn' : 'primary'} />
              <p className="mt-1 text-xs text-muted-foreground">Disponível: <Money value={cs.available} className="font-medium text-foreground" /> · fecha dia {c.closing_day}, vence dia {c.due_day}</p>
              {cs.toPay.map((inv) => (
                <div key={inv.month} className={`mt-4 flex items-center gap-3 rounded-xl p-3 ${inv.status === 'vencida' ? 'bg-destructive/10' : 'bg-warning/15'}`}>
                  <div className="flex-1 text-sm"><p className="font-medium">Fatura {inv.status === 'vencida' ? 'vencida' : 'fechada'} · vence {fmtDate(inv.due)}</p><p className="text-xs text-muted-foreground">Total <Money value={inv.total} />{inv.paid ? <> · pago <Money value={inv.paid} /></> : null}</p></div>
                  <Money value={inv.remaining} className="font-semibold" />
                  <Button size="sm" onClick={() => setPay(inv)}>Pagar</Button>
                </div>
              ))}
              {cs.current ? (
                <div className="mt-4 rounded-xl border p-3 text-sm">
                  <div className="flex justify-between"><span className="font-medium">Fatura atual (aberta)</span><Money value={cs.current.total} className="font-semibold" /></div>
                  <p className="text-xs text-muted-foreground">Fecha {fmtDate(cs.current.closing)} · vence {fmtDate(cs.current.due)} · {cs.current.items.length} lançamentos</p>
                  {cs.current.total > 0 && <Button size="xs" variant="ghost" className="mt-1 px-0" onClick={() => setPay(cs.current)}>Adiantar pagamento</Button>}
                </div>
              ) : <p className="mt-4 text-sm text-muted-foreground">Fatura atual: {fmtDate(invoiceDates(c, invoiceMonthFor(c, t)).due)} — nenhuma compra ainda.</p>}
              {cs.future.length > 0 && (
                <div className="mt-4"><p className="mb-1 text-xs font-medium text-muted-foreground">Próximas faturas (parcelas já contratadas)</p>
                  <ul className="grid gap-1 text-sm">{cs.future.slice(0, 6).map((inv) => <li key={inv.month} className="flex justify-between"><span>{fmtMonthShort(inv.due)}</span><Money value={inv.total} /></li>)}</ul></div>
              )}
              {history.length > 0 && (
                <div className="mt-4"><p className="mb-1 text-xs font-medium text-muted-foreground">Pagamentos</p>
                  <ul className="grid gap-1 text-sm text-muted-foreground">{history.map((inv) => <li key={inv.month} className="flex justify-between"><span>Fatura {fmtMonthShort(inv.due)} · paga</span><Money value={inv.paid} /></li>)}</ul></div>
              )}
              <div className="mt-4 border-t pt-3"><p className="mb-2 text-xs font-medium text-muted-foreground">Simular nova compra parcelada</p><Simulator card={c} /></div>
            </Panel>
          )
        })}
      </div>
      {acc && <AccountDialog acc={acc} onClose={() => setAcc(null)} />}
      {card && <CardDialog card={card} onClose={() => setCard(null)} />}
      <PayDialog inv={pay} onClose={() => setPay(null)} key={pay?.month ?? 'x'} />
    </>
  )
}
