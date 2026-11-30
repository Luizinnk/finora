import { useEffect, useRef, useState } from 'react'
import { Bot, ChevronDown, Send, Sparkles } from 'lucide-react'
import { useData } from '@/lib/store'
import { ask, SUGGESTIONS, type Answer } from '@/lib/assistant'
import { PageHeader } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

function Rich({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}</>
}

function AnswerCard({ a, hidden }: { a: Answer; hidden: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={cn('rounded-2xl border bg-card p-4', a.tone === 'good' && 'border-positive/30', a.tone === 'bad' && 'border-negative/30', a.tone === 'warn' && 'border-warning/40')}>
      <p className="font-semibold"><Rich text={a.title} /></p>
      <div className={cn('mt-2 space-y-1.5 text-sm', hidden && 'money-hidden')}>{a.lines.map((l, i) => <p key={i}><Rich text={l} /></p>)}</div>
      {a.premises.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs text-muted-foreground">Premissas usadas <ChevronDown className={cn('size-3 transition', open && 'rotate-180')} /></button>
          {open && <ul className={cn('mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground', hidden && 'money-hidden')}>{a.premises.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}

export function Assistant() {
  return (
    <>
      <PageHeader title="Assistente financeiro" subtitle="Respostas calculadas com os seus dados reais, sempre com as premissas. Nada é inventado." />
      <AssistantChat />
    </>
  )
}

/** A conversa em si: usada na página e na janela que abre de qualquer tela. */
export function AssistantChat({ compact }: { compact?: boolean }) {
  const { data, hidden } = useData()
  const [q, setQ] = useState('')
  const [chat, setChat] = useState<{ q: string; a: Answer }[]>([])
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [chat])
  const send = (text: string) => {
    const t = text.trim()
    if (!t) return
    setChat((c) => [...c, { q: t, a: ask(t, data) }])
    setQ('')
  }
  return (
    <>
      {!chat.length && (
        <div className="mb-6 rounded-2xl border bg-gradient-to-br from-accent/70 to-card p-5">
          <p className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-primary" /> Pergunte, por exemplo:</p>
          <div className="mt-3 flex flex-wrap gap-2">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border bg-background px-3 py-1.5 text-sm hover:border-primary/50">{s}</button>)}</div>
        </div>
      )}
      <div className="grid gap-4">
        {chat.map((c, i) => (
          <div key={i} className="grid gap-2 animate-in fade-in-0 slide-in-from-bottom-1">
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-sm text-primary-foreground">{c.q}</p>
            <div className="flex max-w-[95%] gap-2"><span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"><Bot className="size-4" /></span><div className="flex-1"><AnswerCard a={c.a} hidden={hidden} /></div></div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(q) }} className={cn('sticky mt-6 flex gap-2 rounded-2xl border bg-background/95 p-2 shadow-sm backdrop-blur', compact ? 'bottom-0' : 'bottom-20 md:bottom-4')}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: Posso comprar um celular de R$ 2.000 em 10x?" className="border-0 shadow-none focus-visible:ring-0" aria-label="Pergunta" />
        <Button type="submit" size="icon" disabled={!q.trim()} aria-label="Enviar"><Send /></Button>
      </form>
      {chat.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{SUGGESTIONS.slice(0, 4).map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted">{s}</button>)}</div>}
    </>
  )
}
