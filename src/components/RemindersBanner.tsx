import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, X } from 'lucide-react'
import { useStore } from '@/lib/store'
import { pushActive, pushSupported } from '@/lib/push'
import { isIOS, isStandalone } from '@/components/InstallIOS'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const KEY = 'finora:aviso-lembretes'

/** Convida a ativar os lembretes de contas (some depois de ativar ou de fechar). */
export function RemindersBanner() {
  const { mode } = useStore()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (mode !== 'real' || localStorage.getItem(KEY) === 'fechado') return
    pushActive().then((on) => setShow(!on)).catch(() => setShow(true))
  }, [mode])
  if (!show) return null
  const iosBrowser = isIOS() && !isStandalone()
  const close = () => { localStorage.setItem(KEY, 'fechado'); setShow(false) }
  return (
    <div className="mb-4 flex items-start gap-3 rounded-2xl border bg-accent/60 p-4 text-sm">
      <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="grid flex-1 gap-2">
        <p className="font-medium">Receba lembretes de contas e faturas a vencer</p>
        {iosBrowser ? (
          <p className="text-muted-foreground">
            No iPhone, os lembretes só chegam pelo FINORA <b className="text-foreground">instalado na tela de início</b>. No Safari, toque em
            Compartilhar › <b className="text-foreground">Adicionar à Tela de Início</b>, abra pelo ícone, entre na conta e ative em Configurações.
          </p>
        ) : pushSupported() ? (
          <p className="text-muted-foreground">Todo dia às 9h, mesmo com o app fechado: 3 dias antes, na véspera e no dia do vencimento.</p>
        ) : (
          <p className="text-muted-foreground">Este navegador não recebe notificações. Os avisos continuam no sino do topo.</p>
        )}
        {!iosBrowser && pushSupported() && (
          <Link to="/configuracoes" className={cn(buttonVariants({ size: 'sm' }), 'w-fit')}>Ativar lembretes</Link>
        )}
      </div>
      <button type="button" onClick={close} aria-label="Fechar aviso" className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
    </div>
  )
}
