import { useEffect, useState } from 'react'
import { Lock, MailCheck, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Seg } from '@/components/bits'
import { Mark } from '@/components/Logo'
import { InstallIOS, isIOS, isStandalone } from '@/components/InstallIOS'

export const translate = (m: string) =>
  /invalid login/i.test(m) ? 'E-mail ou senha incorretos.'
    : /not confirmed/i.test(m) ? 'Confirme seu e-mail pelo link que enviamos antes de entrar.'
    : /already registered|already exists/i.test(m) ? 'Este e-mail já tem conta. Use “Entrar”.'
    : /different from the old/i.test(m) ? 'A nova senha precisa ser diferente da atual.'
    : /password should be|weak/i.test(m) ? 'Use uma senha com pelo menos 8 caracteres.'
    : /email rate limit/i.test(m) ? 'Limite de e-mails atingido. Tente de novo em até 1 hora.'
    : /rate limit|too many|security purposes/i.test(m) ? 'Muitas tentativas. Aguarde um minuto e tente de novo.'
    : /session missing|not authenticated/i.test(m) ? 'O link expirou. Peça um novo em “Esqueci minha senha”.'
    : /fetch/i.test(m) ? 'Sem conexão com o servidor. Verifique a internet.' : m

/**
 * Se a pessoa chegou por um link de e-mail que não funcionou, explica o motivo e limpa o endereço.
 * Roda na primeira tela de login, quando o Supabase já tentou usar o link (se deu certo, o endereço já foi limpo).
 */
function readLinkProblem(): { kind: 'err'; text: string } | null {
  const q = new URLSearchParams(location.search)
  const h = new URLSearchParams(location.hash.replace(/^#\/?/, ''))
  const get = (k: string) => q.get(k) || h.get(k)
  const failed = get('error') || get('error_code') || get('error_description')
  const leftover = q.has('code') || h.has('access_token')
  if (!failed && !leftover) return null
  history.replaceState(null, '', location.pathname)
  if (get('error_code') === 'otp_expired' || /expired|invalid/i.test(get('error_description') || '')) {
    return { kind: 'err', text: 'Este link expirou ou já foi usado. Digite seu e-mail abaixo e toque em “Esqueci minha senha” para receber um novo.' }
  }
  return { kind: 'err', text: 'Este link não pôde ser usado aqui. Se era a confirmação de cadastro, sua conta já está confirmada: é só entrar. Se era para criar uma nova senha, peça um novo em “Esqueci minha senha”.' }
}
let linkProblem: ReturnType<typeof readLinkProblem> | undefined

export function Login() {
  const { enterDemo } = useStore()
  const [tab, setTab] = useState<'entrar' | 'criar'>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'err' | 'ok'; text: string; reset?: boolean } | null>(() => (linkProblem === undefined ? (linkProblem = readLinkProblem()) : linkProblem))
  useEffect(() => { linkProblem = null }, []) // o aviso do link aparece uma vez só
  const redirect = `${location.origin}${location.pathname}`

  const submit = async () => {
    setMsg(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg({ kind: 'err', text: 'Informe um e-mail válido.' })
    if (password.length < 8) return setMsg({ kind: 'err', text: 'A senha precisa ter pelo menos 8 caracteres.' })
    setBusy(true)
    try {
      if (tab === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name: name.trim() }, emailRedirectTo: redirect } })
        if (error) throw error
        // E-mail já cadastrado: o Supabase não avisa por segurança, mas devolve o usuário sem identidades.
        if (data.user && !data.user.identities?.length) {
          setTab('entrar')
          setMsg({ kind: 'err', text: 'Este e-mail já tem conta. Entre com sua senha, ou toque em “Esqueci minha senha”.' })
          return
        }
        if (!data.session) setMsg({ kind: 'ok', text: `Enviamos um link de confirmação para ${email}. Toque no link e depois volte aqui e entre com sua senha. Se o link abrir uma página que não carrega, tudo bem: a conta fica confirmada do mesmo jeito.` })
      }
    } catch (e) {
      const m = (e as Error).message
      // senha errada: oferece o link de nova senha ali mesmo
      setMsg({ kind: 'err', text: translate(m), reset: tab === 'entrar' && /invalid login/i.test(m) })
    } finally { setBusy(false) }
  }
  const forgot = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg({ kind: 'err', text: 'Digite seu e-mail acima para receber o link.' })
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect })
    setBusy(false)
    setMsg(error ? { kind: 'err', text: translate(error.message) } : { kind: 'ok', text: `Enviamos um link para ${email.trim()}. Abra o e-mail (confira também o spam) e toque no link para criar a nova senha.` })
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/60 to-background px-4 py-10 safe-top">
      <div className="w-full max-w-sm animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Mark className="size-12" />
          <h1 className="text-2xl font-semibold tracking-[0.12em]">FINORA</h1>
          <p className="text-sm text-muted-foreground">Seu assistente financeiro pessoal: menos planilha, mais clareza.</p>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <Seg value={tab} onChange={(v) => { setTab(v); setMsg(null) }} className="mb-5 w-full [&>button]:flex-1"
            options={[{ value: 'entrar', label: 'Entrar' }, { value: 'criar', label: 'Criar conta' }]} />
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
            {tab === 'criar' && <Field label="Como quer ser chamado?"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={80} /></Field>}
            <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
            <Field label="Senha" hint={tab === 'criar' ? 'Mínimo de 8 caracteres.' : undefined}>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={tab === 'entrar' ? 'current-password' : 'new-password'} required />
            </Field>
            {msg && (
              <div role="alert" className={`grid gap-2 rounded-lg p-3 text-sm ${msg.kind === 'err' ? 'bg-destructive/10 text-negative' : 'bg-accent text-accent-foreground'}`}>
                <p className="flex gap-2">{msg.kind === 'ok' && <MailCheck className="mt-0.5 size-4 shrink-0" />}{msg.text}</p>
                {msg.reset && (
                  <>
                    <p className="text-foreground">Não lembra a senha? Receba um link no seu e-mail para criar uma nova. Seus dados continuam guardados.</p>
                    <Button type="button" variant="outline" className="text-foreground" onClick={forgot} disabled={busy}>Enviar link para criar nova senha</Button>
                  </>
                )}
              </div>
            )}
            <Button type="submit" size="lg" disabled={busy}>{tab === 'entrar' ? 'Entrar' : 'Criar conta'}</Button>
            {tab === 'entrar' && <button type="button" onClick={forgot} disabled={busy} className="text-sm text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50">Esqueci minha senha</button>}
          </form>
        </div>
        <Button variant="outline" size="lg" className="mt-4 w-full" onClick={enterDemo}><Sparkles /> Explorar com dados de demonstração</Button>
        {isIOS() && !isStandalone() && <InstallIOS className="mt-4" />}
        <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          Seus dados ficam protegidos e isolados por usuário. O FINORA nunca pede a senha do seu banco.
        </p>
      </div>
    </div>
  )
}

/** Tela aberta pelo link "Esqueci minha senha": define a nova senha. */
export function NewPassword() {
  const { endRecovery, signOut } = useStore()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const submit = async () => {
    setMsg('')
    if (password.length < 8) return setMsg('A senha precisa ter pelo menos 8 caracteres.')
    if (password !== confirm) return setMsg('As duas senhas não são iguais.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setMsg(translate(error.message))
    toast.success('Senha nova salva. Pronto, você já está dentro.')
    endRecovery()
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/60 to-background px-4 py-10 safe-top">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center"><Mark className="size-12" /><h1 className="text-xl font-semibold">Crie uma nova senha</h1></div>
        <form className="grid gap-4 rounded-2xl border bg-card p-6 shadow-sm" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <Field label="Nova senha" hint="Mínimo de 8 caracteres."><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus /></Field>
          <Field label="Repita a nova senha"><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
          {msg && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-negative">{msg}</p>}
          <Button type="submit" size="lg" disabled={busy}>Salvar nova senha</Button>
          <button type="button" onClick={() => { endRecovery(); signOut() }} className="text-sm text-muted-foreground underline-offset-2 hover:underline">Voltar ao login</button>
        </form>
      </div>
    </div>
  )
}
