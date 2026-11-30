import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { catIndex, catLabel } from '@/lib/finance'
import { containsPattern, containsTerm, isContainsRule, parseRuleSentence } from '@/lib/categorize'
import { Download, LogOut, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useData, fail } from '@/lib/store'
import { supabase } from '@/lib/supabase'
import { translate } from '@/pages/Login'
import { InstallIOS, isIOS, isStandalone } from '@/components/InstallIOS'
import { disablePush, enablePush, pushActive, pushSupported, testPush } from '@/lib/push'
import { useTheme } from '@/lib/theme'
import { DEFAULT_NOTIFY } from '@/lib/defaults'
import { KIND_LABEL, type CatKind, type NotifyPrefs } from '@/lib/types'
import { norm, parseMoney, today } from '@/lib/format'
import { Field, NSelect, PageHeader, Panel, Seg } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

const NOTIFY_LABEL: Record<keyof NotifyPrefs, string> = {
  bills: 'Contas e faturas vencendo', budget: 'Orçamento chegando a 80%', subscriptions: 'Aumento de preço em assinaturas',
  projection: 'Saldo projetado negativo', goals: 'Meta perto de ser atingida', reports: 'Relatório mensal disponível',
}

export function Settings() {
  const { data, mode, email, saveProfile, create, update, remove, signOut, repo, reload } = useData()
  const { theme, setTheme } = useTheme()
  const p = data.profile
  const [name, setName] = useState(p.display_name ?? '')
  const [income, setIncome] = useState(String(p.monthly_income).replace('.', ','))
  const [incomeType, setIncomeType] = useState(p.income_type)
  const [margin, setMargin] = useState(String(p.safety_margin_pct))
  const [months, setMonths] = useState(String(p.emergency_months))
  const [newCat, setNewCat] = useState('')
  const [newKind, setNewKind] = useState<CatKind>('estilo')
  const notify = { ...DEFAULT_NOTIFY, ...p.settings.notify }

  const saveProfileForm = async () => {
    const m = +margin, e = +months, inc = parseMoney(income)
    if (!(m >= 0 && m <= 50) || !(e >= 1 && e <= 24) || !(inc >= 0)) return toast.error('Confira os valores: margem 0–50%, reserva 1–24 meses.')
    try { await saveProfile({ display_name: name.trim() || null, monthly_income: inc, income_type: incomeType, safety_margin_pct: m, emergency_months: e }); toast.success('Perfil salvo.') } catch (er) { fail(er) }
  }
  const setNotify = (k: keyof NotifyPrefs, v: boolean) => saveProfile({ settings: { ...p.settings, notify: { ...notify, [k]: v } } }).catch(fail)
  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ app: 'FINORA', exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `finora-meus-dados-${today()}.json`; a.click()
  }
  const wipe = async () => {
    if (prompt('Isso apaga TODAS as suas movimentações, contas, cartões, metas e orçamentos. Digite APAGAR para confirmar.') !== 'APAGAR') return
    try { await repo!.deleteAllData(); await reload(); toast.success('Dados apagados.') } catch (e) { fail(e) }
  }
  const deleteAccount = async () => {
    if (prompt('Sua conta e todos os dados serão excluídos para sempre. Digite EXCLUIR para confirmar.') !== 'EXCLUIR') return
    try { await repo!.deleteAccount(); toast.success('Conta excluída.') } catch (e) { fail(e) }
  }
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const changePassword = async () => {
    if (pw.length < 8) return toast.error('A senha precisa ter pelo menos 8 caracteres.')
    if (pw !== pw2) return toast.error('As duas senhas não são iguais.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) return toast.error(translate(error.message))
    setPw(''); setPw2('')
    toast.success('Senha alterada.')
  }
  const roots = data.categories.filter((c) => !c.parent_id)

  return (
    <>
      <PageHeader title="Configurações" subtitle={mode === 'demo' ? 'Modo demonstração: as alterações ficam só neste aparelho.' : email ?? undefined} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Perfil e renda">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); saveProfileForm() }}>
            <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Renda mensal (R$)"><Input inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} className="tnum" /></Field>
              <Field label="Tipo de renda"><Seg value={incomeType} onChange={setIncomeType} options={[{ value: 'fixa', label: 'Fixa' }, { value: 'variavel', label: 'Variável' }]} /></Field>
              <Field label="Margem de segurança (%)" hint="Separada no “quanto posso gastar”."><Input type="number" min={0} max={50} value={margin} onChange={(e) => setMargin(e.target.value)} /></Field>
              <Field label="Reserva de emergência (meses)" hint="De gastos essenciais."><Input type="number" min={1} max={24} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
            </div>
            <div className="flex justify-end"><Button type="submit">Salvar</Button></div>
          </form>
        </Panel>
        {!isStandalone() && (
          <Panel title="Instalar no iPhone ou iPad">
            <InstallIOS bare />
          </Panel>
        )}
        <Panel title="Aparência">
          <Field label="Tema"><Seg value={theme} onChange={setTheme} options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Escuro' }, { value: 'system', label: 'Automático' }]} /></Field>
          <p className="mt-4 text-sm text-muted-foreground">Para esconder os valores, toque no ícone de olho no topo. A escolha fica salva neste aparelho.</p>
        </Panel>
        <Panel title="Notificações">
          <ul className="grid gap-3">
            {(Object.keys(NOTIFY_LABEL) as (keyof NotifyPrefs)[]).map((k) => (
              <li key={k} className="flex items-center justify-between text-sm"><span>{NOTIFY_LABEL[k]}</span><Switch checked={notify[k]} onCheckedChange={(v: boolean) => setNotify(k, v)} aria-label={NOTIFY_LABEL[k]} /></li>
            ))}
          </ul>
          <PushControls demo={mode === 'demo'} onEnabled={() => saveProfile({ settings: { ...p.settings, systemNotifications: true } }).catch(fail)} />
        </Panel>
        <Panel title="Categorias">
          <ul className="grid max-h-72 gap-1 overflow-y-auto pr-1 text-sm">
            {roots.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <Input defaultValue={c.name} className="h-8" aria-label="Nome da categoria" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.name && update('categories', c.id, { name: e.target.value.trim() }).catch(fail)} />
                <NSelect value={c.kind} className="h-8 w-36" onChange={(e) => update('categories', c.id, { kind: e.target.value }).catch(fail)} aria-label="Tipo">{(Object.keys(KIND_LABEL) as CatKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</NSelect>
                <Button variant="ghost" size="icon-sm" aria-label={`Excluir ${c.name}`} onClick={() => confirm(`Excluir “${c.name}” e suas subcategorias? As movimentações ficam sem categoria.`) && remove('categories', [c.id]).catch(fail)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newCat.trim()) create('categories', [{ name: newCat.trim(), kind: newKind, icon: 'circle-dashed' }]).then(() => setNewCat('')).catch(fail) }}>
            <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Nova categoria" className="h-8" />
            <NSelect value={newKind} onChange={(e) => setNewKind(e.target.value as CatKind)} className="h-8 w-36">{(Object.keys(KIND_LABEL) as CatKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</NSelect>
            <Button size="sm" type="submit"><Plus /></Button>
          </form>
        </Panel>
        <RulesPanel />
        <Panel title="Integrações" action={<Link to="/automacoes" className="text-xs text-primary hover:underline">Registro automático e bancos</Link>}>
          <ul className="grid gap-3 text-sm">
            <li><b>Registro automático</b> — <span className="text-muted-foreground">Atalho do iPhone (compras com Apple Pay) disponível; app Android complementar em preparação. Veja em <Link to="/automacoes" className="text-primary hover:underline">Registro automático e bancos</Link>.</span></li>
            <li><b>Open Finance (sincronização com bancos)</b> — <span className="text-muted-foreground">não ativo. Exige contratar um provedor autorizado (ex.: Pluggy, Belvo) e configurar as credenciais no servidor. Enquanto isso, importe extratos CSV/OFX.</span></li>
            <li><b>IA generativa</b> — <span className="text-muted-foreground">não ativa. O assistente usa um motor próprio com os seus dados. Para respostas livres, é preciso uma chave de API guardada no servidor (nunca no app).</span></li>
            <li><b>Leitura de comprovantes por foto</b> — <span className="text-muted-foreground">não ativa: depende da mesma IA no servidor.</span></li>
            <li><b>Cotações de investimentos</b> — <span className="text-muted-foreground">não ativas: dependem de uma fonte de dados confiável.</span></li>
          </ul>
        </Panel>
        {mode === 'real' && (
          <Panel title="Senha">
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); changePassword() }}>
              <input type="email" value={email ?? ''} autoComplete="username" readOnly hidden />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Nova senha" hint="Mínimo de 8 caracteres."><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
                <Field label="Repita a nova senha"><Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></Field>
              </div>
              <div className="flex justify-end"><Button type="submit" variant="outline">Alterar senha</Button></div>
            </form>
          </Panel>
        )}
        <Panel title="Privacidade e dados (LGPD)">
          <div className="grid gap-2">
            <Button variant="outline" onClick={exportAll}><Download /> Exportar todos os meus dados (JSON)</Button>
            <Button variant="outline" onClick={signOut}><LogOut /> {mode === 'demo' ? 'Sair da demonstração' : 'Sair desta conta'}</Button>
            <Button variant="destructive" onClick={wipe}><Trash2 /> Apagar todos os dados</Button>
            {mode === 'real' && <Button variant="destructive" onClick={deleteAccount}>Excluir minha conta</Button>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Seus dados ficam no banco do FINORA (Supabase, região São Paulo), isolados por usuário. O FINORA não vende nem compartilha dados e nunca pede a senha do seu banco. Para ter uma cópia sua, use “Exportar todos os meus dados” de vez em quando (o plano gratuito do Supabase não inclui backups automáticos para download).</p>
        </Panel>
      </div>
    </>
  )
}

/** Lembretes no aparelho, mesmo com o app fechado (push do servidor, todo dia às 9h). */
function PushControls({ demo, onEnabled }: { demo: boolean; onEnabled: () => void }) {
  const [active, setActive] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { pushActive().then(setActive).catch(() => setActive(false)) }, [])
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    try { await fn(); toast.success(ok) } catch (e) { fail(e) } finally { setBusy(false); setActive(await pushActive().catch(() => false)) }
  }
  const info = <p className="mt-2 text-xs text-muted-foreground">Todo dia às 9h chegam as contas e faturas que vencem (3 dias antes, na véspera e no dia) e os avisos marcados acima, mesmo com o FINORA fechado. Eles também aparecem no sino do topo.</p>
  if (demo) return <p className="mt-4 text-sm text-muted-foreground">Os lembretes no aparelho funcionam com a sua conta (fora do modo demonstração).</p>
  if (isIOS() && !isStandalone()) return <p className="mt-4 rounded-lg bg-accent p-3 text-sm text-accent-foreground">No iPhone, os lembretes só funcionam com o FINORA instalado na tela de início. Instale (veja “Instalar no iPhone ou iPad”), abra pelo ícone e ative aqui.</p>
  if (!pushSupported()) return <p className="mt-4 text-sm text-muted-foreground">Este navegador não recebe notificações. Use o Chrome, Edge, Firefox ou o FINORA instalado no iPhone (iOS 16.4 ou mais novo).</p>
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {active ? (
          <>
            <Button variant="outline" disabled={busy} onClick={() => run(testPush, 'Teste enviado. A notificação chega em alguns segundos.')}>Enviar notificação de teste</Button>
            <Button variant="ghost" disabled={busy} onClick={() => run(disablePush, 'Lembretes desativados neste aparelho.')}>Desativar</Button>
          </>
        ) : (
          <Button disabled={busy || active === null} onClick={() => run(async () => { await enablePush(); onEnabled(); await testPush().catch(() => {}) }, 'Lembretes ativados neste aparelho.')}>Ativar lembretes neste aparelho</Button>
        )}
      </div>
      {active && <p className="mt-2 text-sm font-medium text-positive">Lembretes ativos neste aparelho ✓</p>}
      {info}
    </>
  )
}

/** Regras automáticas: "Sempre que eu comprar no iFood, colocar na categoria Alimentação". */
function RulesPanel() {
  const { data, repo, reload, updateManyTx, remove } = useData()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const idx = catIndex(data.categories)
  const rules = data.rules.filter((r) => isContainsRule(r.pattern)).sort((a, b) => containsTerm(a.pattern).localeCompare(containsTerm(b.pattern)))
  const learned = data.rules.filter((r) => !isContainsRule(r.pattern)).length
  const parsed = text.trim() ? parseRuleSentence(text, data.categories) : null
  const save = async () => {
    if (!parsed) return toast.error('Escreva assim: “Sempre que eu comprar no iFood, colocar na categoria Alimentação”.')
    if (!parsed.categoryId) return toast.error(`Não achei a categoria “${parsed.categoryName}”. Confira o nome em Categorias.`)
    setBusy(true)
    try {
      await repo!.upsertRule(containsPattern(parsed.term), parsed.categoryId, 5)
      await reload()
      const term = norm(parsed.term)
      const inside = (c: string | null) => c === parsed.categoryId || (!!c && idx.byId.get(c)?.parent_id === parsed.categoryId) // já está nela (ou numa subcategoria dela)
      const similar = data.transactions.filter((x) => (x.type === 'despesa' || x.type === 'receita') && !inside(x.category_id) && ` ${norm(x.description)} `.includes(` ${term} `))
      toast.success(`Regra criada: “${parsed.term}” → ${catLabel(parsed.categoryId, idx)}.`, similar.length ? {
        duration: 9000, action: { label: `Aplicar às ${similar.length} anteriores`, onClick: () => updateManyTx(similar.map((x) => x.id), { category_id: parsed.categoryId!, needs_review: false }).then(() => toast.success('Atualizadas.')).catch(fail) },
      } : undefined)
      setText('')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  return (
    <Panel title="Regras automáticas">
      <p className="mb-2 text-sm text-muted-foreground">Escreva do seu jeito. As próximas movimentações já entram na categoria certa.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Sempre que eu comprar no iFood, colocar na categoria Alimentação" />
        <Button type="submit" disabled={busy}>Criar</Button>
      </form>
      {parsed && <p className="mt-1.5 text-xs text-muted-foreground">Entendi: quando a descrição tiver “{parsed.term}” → {parsed.categoryId ? catLabel(parsed.categoryId, idx) : <span className="text-negative">categoria “{parsed.categoryName}” não encontrada</span>}</p>}
      <ul className="mt-3 grid max-h-60 gap-1 overflow-y-auto text-sm">
        {rules.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-1.5">
            <span className="flex-1">Sempre que tiver <b>“{containsTerm(r.pattern)}”</b> → {catLabel(r.category_id, idx)}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Apagar regra" onClick={() => remove('category_rules', [r.id]).catch(fail)}><Trash2 /></Button>
          </li>
        ))}
      </ul>
      {!rules.length && <p className="mt-2 text-xs text-muted-foreground">Nenhuma regra ainda. Ao trocar a categoria de uma movimentação, eu também ofereço criar uma.</p>}
      {learned > 0 && <p className="mt-2 text-xs text-muted-foreground">Além disso, aprendi {learned} {learned === 1 ? 'padrão' : 'padrões'} com as suas correções.</p>}
    </Panel>
  )
}
