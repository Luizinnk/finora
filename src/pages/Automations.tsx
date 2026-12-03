import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Apple, Building2, CheckCircle2, Copy, Pause, Play, Plus, Smartphone, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { fail, useData } from '@/lib/store'
import { supabase } from '@/lib/supabase'
import { BANKS, describe, parseNotification } from '@/lib/notify-parser'
import { findMatch } from '@/lib/reconcile'
import { suggestCategory } from '@/lib/categorize'
import { brl, norm, plural, today } from '@/lib/format'
import { Field, Flow, PageHeader, Panel } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

const ENDPOINT = 'https://gxildxfyiawegjqesdyq.supabase.co/functions/v1/registro-automatico'
interface Device { id: string; name: string; kind: 'android' | 'atalho_iphone' | 'outro'; token_hint: string; enabled: boolean; banks: string[]; last_seen_at: string | null; created_at: string }
interface Event { id: string; bank: string | null; received_at: string; outcome: string; detail: string | null; parsed: { amount?: number; direction?: string; counterpart?: string } }
interface Conn { id: string; provider: string; institution: string; status: string; last_sync_at: string | null; last_error: string | null }
const OUTCOME: Record<string, { label: string; cls: string }> = {
  criada: { label: 'Registrada', cls: 'text-positive' }, revisao: { label: 'Registrada · revisar', cls: 'text-warning-ink' }, duplicada: { label: 'Já existia', cls: 'text-muted-foreground' },
  confirmou: { label: 'Confirmou', cls: 'text-positive' }, ignorada: { label: 'Ignorada', cls: 'text-muted-foreground' }, erro: { label: 'Falhou', cls: 'text-negative' },
}
const ago = (iso: string | null) => {
  if (!iso) return 'nunca'
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 2 ? 'agora há pouco' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} ${plural(Math.round(m / 1440), 'dia', 'dias')}`
}

export function Automations() {
  const { data, mode, addTx } = useData()
  const real = mode === 'real'
  const [devices, setDevices] = useState<Device[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [conns, setConns] = useState<Conn[]>([])
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<{ token: string; kind: Device['kind'] } | null>(null)
  const [sample, setSample] = useState('')

  const load = useCallback(async () => {
    if (!real) return
    const [d, e, c] = await Promise.all([
      supabase.from('automation_devices').select('id, name, kind, token_hint, enabled, banks, last_seen_at, created_at').order('created_at'),
      supabase.from('notification_events').select('id, bank, received_at, outcome, detail, parsed').order('received_at', { ascending: false }).limit(30),
      supabase.from('bank_connections').select('id, provider, institution, status, last_sync_at, last_error').order('created_at'),
    ])
    setDevices((d.data as Device[]) ?? []); setEvents((e.data as Event[]) ?? []); setConns((c.data as Conn[]) ?? [])
  }, [real])
  useEffect(() => { load() }, [load])

  const auto = data.transactions.filter((x) => x.source === 'notificacao' || x.source === 'atalho' || x.source === 'open_finance')
  const review = data.transactions.filter((x) => x.needs_review).length
  const weekAgo = Date.now() - 7 * 86400e3
  const errors = events.filter((e) => e.outcome === 'erro' && Date.parse(e.received_at) > weekAgo).length
  const stale = devices.filter((d) => d.enabled && d.last_seen_at && Date.now() - Date.parse(d.last_seen_at) > 4 * 86400e3)
  const lastSync = [...devices.map((d) => d.last_seen_at), ...conns.map((c) => c.last_sync_at)].filter(Boolean).sort().at(-1) ?? null
  const active = devices.some((d) => d.enabled)

  const toggle = async (d: Device, enabled: boolean) => {
    const { error } = await supabase.from('automation_devices').update({ enabled }).eq('id', d.id)
    if (error) return fail(error)
    toast.success(enabled ? `${d.name}: registro automático ligado.` : `${d.name}: pausado. Nada novo entra até você religar.`)
    load()
  }
  const removeDevice = async (d: Device) => {
    if (!confirm(`Remover “${d.name}”? O código dele para de funcionar na hora. As movimentações já registradas continuam.`)) return
    const { error } = await supabase.from('automation_devices').delete().eq('id', d.id)
    if (error) return fail(error)
    load()
  }
  const pauseAll = async (enabled: boolean) => {
    const { error } = await supabase.from('automation_devices').update({ enabled }).in('id', devices.map((d) => d.id))
    if (error) return fail(error)
    toast.success(enabled ? 'Tudo ligado.' : 'Todas as automações pausadas.')
    load()
  }

  // ----- testar o leitor (no próprio aparelho, nada é enviado) -----
  const parsed = useMemo(() => (sample.trim() ? parseNotification(sample) : null), [sample])
  const registerSample = async () => {
    if (!parsed?.ok || !parsed.amount) return
    const type = parsed.direction === 'entrada' ? 'receita' : 'despesa'
    const description = describe(parsed)
    const bankN = norm(parsed.bank ?? '')
    const card = parsed.method === 'credito' ? data.cards.find((c) => !c.archived && bankN && norm(c.name).includes(bankN)) ?? null : null
    const account = card ? null : data.accounts.find((a) => !a.archived && a.kind !== 'investimento' && bankN && norm(a.name).includes(bankN)) ?? null
    const dup = findMatch({ type, amount: parsed.amount, date: today(), description, account_id: account?.id, card_id: card?.id, source: 'notificacao' }, data.transactions)
    if (dup) return toast(`Já está no extrato: “${dup.description}”. Não registrei de novo.`)
    const category = suggestCategory(description, type, data)
    const time = new Date().toTimeString().slice(0, 8)
    try {
      await addTx({ type, description, amount: parsed.amount, date: today(), time, category_id: category, account_id: account?.id ?? null, card_id: card?.id ?? null,
        payment_method: card ? 'credito' : parsed.method ?? 'outro', status: 'pago', installments: 1, recurrence: 'nenhuma', source: 'notificacao',
        needs_review: !category || (!card && !account), review_reason: [!category && 'Categoria desconhecida', !card && !account && 'Banco não encontrado nas suas contas'].filter(Boolean).join(' · ') || null })
      toast.success('Registrada no extrato.')
      setSample('')
    } catch (e) { fail(e) }
  }

  return (
    <>
      <PageHeader title="Registro automático e bancos" subtitle="Movimentações entrando sozinhas no seu extrato, com segurança e sem pedir senha de banco." />

      {/* status das automações */}
      <Panel title="Status das automações">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div><dt className="text-muted-foreground">Registro automático</dt><dd className={cn('font-semibold', active ? 'text-positive' : 'text-muted-foreground')}>{!real ? 'Só com a sua conta' : active ? 'Ativado' : devices.length ? 'Pausado' : 'Desativado'}</dd></div>
          <div><dt className="text-muted-foreground">Bancos conectados</dt><dd className="font-semibold">{conns.filter((c) => c.status === 'ativo').length || 'Nenhum'}</dd></div>
          <div><dt className="text-muted-foreground">Última sincronização</dt><dd className="font-semibold">{ago(lastSync)}</dd></div>
          <div><dt className="text-muted-foreground">Registradas automaticamente</dt><dd className="font-semibold">{auto.length}</dd></div>
          <div><dt className="text-muted-foreground">Precisam de revisão</dt><dd>{review ? <Link to="/atencao" className="font-semibold text-warning-ink hover:underline">{review} · revisar</Link> : <span className="font-semibold">Nenhuma</span>}</dd></div>
          <div><dt className="text-muted-foreground">Problemas de conexão</dt><dd className={cn('font-semibold', (errors || stale.length) && 'text-negative')}>{errors ? `${errors} ${plural(errors, 'falha', 'falhas')} em 7 dias` : stale.length ? `${stale.map((d) => d.name).join(', ')} sem enviar há dias` : 'Nenhum'}</dd></div>
        </dl>
        {real && devices.length > 0 && <div className="mt-4 flex gap-2">{active ? <Button size="sm" variant="outline" onClick={() => pauseAll(false)}><Pause /> Pausar tudo</Button> : <Button size="sm" variant="outline" onClick={() => pauseAll(true)}><Play /> Ligar tudo</Button>}</div>}
        <p className="mt-4 flex gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground"><AlertTriangle className="size-4 shrink-0 text-warning-ink" />A captura automática pode não pegar todas as movimentações (o banco pode não notificar, o celular pode estar sem internet). Confira de vez em quando com o extrato do banco: importe o arquivo em Meu extrato › Importar e o FINORA junta o que for igual, sem duplicar.</p>
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* aparelhos */}
        <Panel title="Meus aparelhos" action={real && <Button size="sm" onClick={() => setAdding(true)}><Plus /> Adicionar</Button>}>
          {!real ? <p className="text-sm text-muted-foreground">Entre com a sua conta para ligar o registro automático.</p> : !devices.length ? (
            <div className="grid gap-2 text-sm text-muted-foreground">
              <p>Nenhum aparelho ligado ainda. Escolha como capturar:</p>
              <ul className="grid gap-2">
                <li className="flex gap-2"><Apple className="size-4 shrink-0 text-foreground" /><span><b className="text-foreground">iPhone:</b> um Atalho registra sozinho cada compra feita com a Carteira (Apple Pay). O iPhone não deixa apps lerem notificações de outros apps.</span></li>
                <li className="flex gap-2"><Smartphone className="size-4 shrink-0 text-foreground" /><span><b className="text-foreground">Android:</b> app complementar que lê só as notificações dos bancos que você escolher (em preparação).</span></li>
              </ul>
              <Button className="mt-1 w-fit" onClick={() => setAdding(true)}><Plus /> Adicionar aparelho</Button>
            </div>
          ) : (
            <ul className="divide-y">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-3 text-sm">
                  {d.kind === 'atalho_iphone' ? <Apple className="size-5 shrink-0" /> : <Smartphone className="size-5 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{d.name} <span className="font-normal text-muted-foreground">· código …{d.token_hint}</span></p>
                    <p className="text-xs text-muted-foreground">{d.kind === 'atalho_iphone' ? 'Atalho do iPhone' : 'Android'} · último envio {ago(d.last_seen_at)}{d.banks.length ? ` · ${d.banks.join(', ')}` : ''}</p>
                  </div>
                  <Switch checked={d.enabled} onCheckedChange={(v: boolean) => toggle(d, v)} aria-label={d.enabled ? 'Pausar' : 'Ligar'} />
                  <Button variant="ghost" size="icon-sm" onClick={() => removeDevice(d)} aria-label={`Remover ${d.name}`}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* testar o leitor */}
        <Panel title={<span className="flex items-center gap-1.5"><Wand2 className="size-4" /> Testar com uma notificação</span>}>
          <p className="mb-2 text-sm text-muted-foreground">Cole o texto de uma notificação do banco. A leitura é feita aqui no aparelho; nada é enviado até você confirmar.</p>
          <Textarea value={sample} onChange={(e) => setSample(e.target.value)} rows={3} placeholder="Ex.: Você fez um Pix de R$ 45,00 para João." maxLength={600} />
          {parsed && (
            <div className="mt-3 rounded-xl border bg-muted/40 p-3 text-sm">
              {parsed.ok ? (
                <>
                  <p className="flex items-center gap-1.5 font-medium"><CheckCircle2 className="size-4 text-positive" /> Entendi: {describe(parsed)}</p>
                  <p className="mt-1 text-muted-foreground"><Flow value={parsed.amount ?? 0} dir={parsed.direction === 'entrada' ? 'in' : 'out'} className="font-semibold" />{parsed.bank ? ` · ${parsed.bank}` : ''}{parsed.method ? ` · ${parsed.method}` : ''}{parsed.installments ? ` · ${parsed.installments}x` : ''}</p>
                  <Button size="sm" className="mt-2" onClick={registerSample}>Registrar no extrato</Button>
                </>
              ) : <p className="text-muted-foreground">Não vou registrar: {parsed.ignored}{parsed.amount ? ` (${brl(parsed.amount)})` : ''}.</p>}
            </div>
          )}
        </Panel>
      </div>

      {real && events.length > 0 && (
        <Panel className="mt-4" title="Últimos eventos recebidos">
          <ul className="divide-y text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">{new Date(e.received_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="min-w-0 flex-1 truncate">{e.parsed?.counterpart || e.bank || '—'}{e.detail ? <span className="text-xs text-muted-foreground"> · {e.detail}</span> : null}</span>
                {e.parsed?.amount ? <Flow value={e.parsed.amount} dir={e.parsed.direction === 'entrada' ? 'in' : 'out'} className="text-sm" /> : null}
                <span className={cn('w-full shrink-0 text-right text-xs font-medium sm:w-32', OUTCOME[e.outcome]?.cls)}>{OUTCOME[e.outcome]?.label ?? e.outcome}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/* Open Finance */}
      <Panel className="mt-4" title={<span className="flex items-center gap-1.5"><Building2 className="size-4" /> Conectar meus bancos (Open Finance)</span>}>
        {conns.length ? (
          <ul className="mb-3 divide-y text-sm">{conns.map((c) => <li key={c.id} className="flex justify-between py-2"><span>{c.institution} <span className="text-muted-foreground">· {c.provider}</span></span><span className={c.status === 'ativo' ? 'text-positive' : 'text-negative'}>{c.status} · {ago(c.last_sync_at)}</span></li>)}</ul>
        ) : <p className="mb-3 text-sm font-medium">Nenhum banco conectado.</p>}
        <div className="grid gap-2 text-sm text-muted-foreground">
          <p>Com o Open Finance, o seu banco envia saldos, extratos, cartões e faturas direto para o FINORA, depois que <b className="text-foreground">você autoriza no aplicativo do próprio banco</b>. O FINORA nunca pede a sua senha bancária.</p>
          <p>Para ligar, é preciso <b className="text-foreground">contratar um provedor autorizado pelo Banco Central</b> (por exemplo Pluggy ou Belvo) e guardar as credenciais dele no servidor. Isso ainda não foi feito, então este recurso está <b className="text-foreground">desligado</b>. Nada aqui finge estar conectado.</p>
        </div>
        <Button className="mt-3 h-auto w-full whitespace-normal py-2 sm:w-auto" variant="outline" disabled>Conectar banco · indisponível até a contratação</Button>
      </Panel>

      <AddDevice open={adding} onClose={() => setAdding(false)} onCreated={(token, kind) => { setAdding(false); setCreated({ token, kind }); load() }} />
      <TokenDialog value={created} onClose={() => setCreated(null)} />
    </>
  )
}

function AddDevice({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (token: string, kind: Device['kind']) => void }) {
  const [kind, setKind] = useState<Device['kind']>('atalho_iphone')
  const [name, setName] = useState('')
  const [banks, setBanks] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const create = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('criar_dispositivo', { p_name: name.trim() || (kind === 'atalho_iphone' ? 'Meu iPhone' : 'Meu Android'), p_kind: kind, p_banks: kind === 'android' ? banks : [] })
    setBusy(false)
    if (error) return fail(error)
    setName(''); setBanks([])
    onCreated((data as { token: string }).token, kind)
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Adicionar aparelho</DialogTitle><DialogDescription>Cada aparelho recebe um código próprio, que você pode pausar ou apagar quando quiser.</DialogDescription></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            {([['atalho_iphone', 'iPhone (Atalho)', Apple], ['android', 'Android', Smartphone]] as const).map(([k, l, I]) => (
              <button key={k} onClick={() => setKind(k)} className={cn('flex flex-col items-center gap-1 rounded-xl border p-3 text-sm', kind === k && 'border-primary bg-accent')}><I className="size-5" />{l}</button>
            ))}
          </div>
          <Field label="Nome do aparelho"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'atalho_iphone' ? 'Meu iPhone' : 'Meu Android'} maxLength={60} /></Field>
          {kind === 'android' && (
            <Field label="Quais bancos monitorar" hint="Só as notificações desses apps são lidas. Os formatos de cada banco ainda estão sendo validados.">
              <div className="flex flex-wrap gap-1.5">{BANKS.map((b) => <button key={b.id} type="button" onClick={() => setBanks((p) => (p.includes(b.name) ? p.filter((x) => x !== b.name) : [...p, b.name]))} className={cn('rounded-full border px-2.5 py-1 text-xs', banks.includes(b.name) && 'border-primary bg-primary text-primary-foreground')}>{b.name}</button>)}</div>
            </Field>
          )}
          {kind === 'android' && <p className="rounded-lg bg-warning/15 p-2.5 text-xs text-warning-ink">O aplicativo Android complementar ainda não foi publicado. Você pode criar o código agora; ele será usado quando o app estiver disponível.</p>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={create} disabled={busy}>Criar código</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function TokenDialog({ value, onClose }: { value: { token: string; kind: Device['kind'] } | null; onClose: () => void }) {
  const copy = (s: string) => navigator.clipboard.writeText(s).then(() => toast.success('Copiado.')).catch(() => toast.error('Não consegui copiar. Selecione e copie manualmente.'))
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Código do aparelho</DialogTitle><DialogDescription>Ele aparece <b>só agora</b>. Guarde num lugar seguro: quem tiver o código consegue registrar movimentações na sua conta (mas não consegue ver nada).</DialogDescription></DialogHeader>
        {value && (
          <div className="grid gap-3 text-sm">
            <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-2"><code className="min-w-0 flex-1 break-all text-xs">{value.token}</code><Button size="icon-sm" variant="ghost" onClick={() => copy(value.token)} aria-label="Copiar código"><Copy /></Button></div>
            {value.kind === 'atalho_iphone' ? (
              <div className="grid gap-3">
                <a href={`${import.meta.env.BASE_URL}FINORA-Compras.shortcut`} target="_blank" rel="noopener" onClick={() => copy(value.token)} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground"><Apple className="size-4" /> Instalar atalho pronto</a>
                <ol className="grid list-decimal gap-1.5 pl-5 text-muted-foreground">
                  <li>Toque em <b className="text-foreground">Instalar atalho pronto</b> (o código já é copiado). Se perguntar, toque em <b className="text-foreground">Baixar</b> e abra o arquivo.</li>
                  <li>No iPhone, toque em <b className="text-foreground">Adicionar Atalho</b> e <b className="text-foreground">cole o código</b> quando ele pedir.</li>
                  <li>No app <b className="text-foreground">Atalhos</b>: <b className="text-foreground">Automação</b> › <b className="text-foreground">Nova Automação</b> › busque <b className="text-foreground">Transação</b> › marque seus cartões › <b className="text-foreground">Executar Imediatamente</b> › <b className="text-foreground">Seguinte</b> › escolha <b className="text-foreground">FINORA-Compras</b> na lista.</li>
                  <li>Pronto: cada compra com Apple Pay entra no extrato em segundos. Para testar a ligação, abra o atalho e toque ▶️: aparece aqui como “Ignorada · sem valor” (normal, sem compra).</li>
                </ol>
                <details className="text-muted-foreground">
                  <summary className="cursor-pointer text-xs">Prefiro montar na mão</summary>
                  <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-xs">
                    <li>Atalhos › Automação › Nova Automação › Transação › seus cartões › Executar Imediatamente › Seguinte › Nova Automação em Branco.</li>
                    <li>Ação <b>Obter Conteúdo do URL</b> com o endereço abaixo, método <b>POST</b>.</li>
                    <li>Cabeçalho <code>Authorization</code> = <code>Bearer</code> + espaço + o código.</li>
                    <li>Corpo JSON (Texto): <code>amount</code> = Entrada do Atalho › Valor, <code>merchant</code> = › Comerciante, <code>card</code> = › Cartão ou Passe.</li>
                  </ol>
                </details>
              </div>
            ) : (
              <p className="text-muted-foreground">Quando o app Android estiver disponível, cole este código nele. Os requisitos do app estão documentados no projeto (docs/registro-automatico.md).</p>
            )}
            <div><p className="mb-1 text-xs text-muted-foreground">Endereço</p><div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-2"><code className="min-w-0 flex-1 break-all text-xs">{ENDPOINT}</code><Button size="icon-sm" variant="ghost" onClick={() => copy(ENDPOINT)} aria-label="Copiar endereço"><Copy /></Button></div></div>
            <div className="flex justify-end"><Button onClick={onClose}>Guardei o código</Button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
