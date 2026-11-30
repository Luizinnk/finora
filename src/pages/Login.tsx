import { useState } from 'react'
import { Lock, MailCheck, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Seg } from '@/components/bits'
import { Mark } from '@/components/Logo'

const translate = (m: string) =>
  /invalid login/i.test(m) ? 'E-mail ou senha incorretos.'
    : /not confirmed/i.test(m) ? 'Confirme seu e-mail pelo link que enviamos antes de entrar.'
      : /already registered|already exists/i.test(m) ? 'Este e-mail já tem conta. Use “Entrar”.'
        : /password should be|weak/i.test(m) ? 'Use uma senha com pelo menos 8 caracteres.'
          : /rate limit|too many/i.test(m) ? 'Muitas tentativas. Aguarde alguns minutos.'
            : /fetch/i.test(m) ? 'Sem conexão com o servidor. Verifique a internet.' : m

export function Login() {
  const { enterDemo } = useStore()
  const [tab, setTab] = useState<'entrar' | 'criar'>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'err' | 'ok'; text: string } | null>(null)
  const redirect = `${location.origin}${location.pathname}`

  const submit = async () => {
    setMsg(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg({ kind: 'err', text: 'Informe um e-mail válido.' })
    if (password.length < 8) return setMsg({ kind: 'err', text: 'A senha precisa ter pelo menos 8 caracteres.' })
    setBusy(true)
    try {
      if (tab === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name: name.trim() }, emailRedirectTo: redirect } })
        if (error) throw error
        if (!data.session) setMsg({ kind: 'ok', text: `Enviamos um link de confirmação para ${email}. Depois de confirmar, volte aqui e entre com sua senha.` })
      }
    } catch (e) {
      setMsg({ kind: 'err', text: translate((e as Error).message) })
    } finally { setBusy(false) }
  }
  const forgot = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg({ kind: 'err', text: 'Digite seu e-mail acima para receber o link.' })
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    setMsg(error ? { kind: 'err', text: translate(error.message) } : { kind: 'ok', text: 'Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha.' })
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
              <p role="alert" className={`flex gap-2 rounded-lg p-3 text-sm ${msg.kind === 'err' ? 'bg-destructive/10 text-negative' : 'bg-accent text-accent-foreground'}`}>
                {msg.kind === 'ok' && <MailCheck className="mt-0.5 size-4 shrink-0" />}{msg.text}
              </p>
            )}
            <Button type="submit" size="lg" disabled={busy}>{tab === 'entrar' ? 'Entrar' : 'Criar conta'}</Button>
            {tab === 'entrar' && <button type="button" onClick={forgot} className="text-xs text-muted-foreground underline-offset-2 hover:underline">Esqueci minha senha</button>}
          </form>
        </div>
        <Button variant="outline" size="lg" className="mt-4 w-full" onClick={enterDemo}><Sparkles /> Explorar com dados de demonstração</Button>
        <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          Seus dados ficam protegidos e isolados por usuário. O FINORA nunca pede a senha do seu banco.
        </p>
      </div>
    </div>
  )
}
