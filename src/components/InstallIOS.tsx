import { Download, Smartphone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

const PROFILE_URL = `${import.meta.env.BASE_URL}FINORA.mobileconfig`

function Steps() {
  return (
    <>
      <a href={PROFILE_URL} className={cn(buttonVariants({ size: 'lg' }), 'w-full')}><Download /> Baixar o FINORA para o iPhone</a>
      <ol className="mt-3 grid list-decimal gap-1.5 pl-5 text-sm text-muted-foreground">
        <li>Abra este site no <b className="text-foreground">Safari</b> e toque no botão acima. Se aparecer <b className="text-foreground">Permitir</b> ou <b className="text-foreground">Baixar</b>, toque nele.</li>
        <li>Se o iPhone só baixou o arquivo: toque na setinha de downloads do Safari (ou abra o app Arquivos › Transferências) e toque em <b className="text-foreground">FINORA.mobileconfig</b>. Vai aparecer “Perfil transferido”.</li>
        <li>Abra o app <b className="text-foreground">Ajustes</b> e toque em <b className="text-foreground">Perfil Transferido</b>, logo no topo.</li>
        <li>Toque em <b className="text-foreground">Instalar</b> (no canto de cima), digite o código do iPhone e toque em Instalar de novo.</li>
        <li>Pronto: o ícone do FINORA aparece na tela de início e abre em tela cheia, como um app.</li>
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        O iPhone mostra “Não verificado” porque o perfil não tem assinatura paga da Apple. Ele só cria o atalho: não instala programas
        nem dá acesso ao aparelho. Para tirar: Ajustes › Geral › VPN e Gerenciamento de Dispositivos › FINORA › Remover.
        Outro jeito, sem perfil: no Safari, toque em Compartilhar › Adicionar à Tela de Início.
      </p>
    </>
  )
}

/** Instalação no iPhone por perfil (Web Clip). `bare` = sem moldura, para usar dentro de um painel. */
export function InstallIOS({ className, bare }: { className?: string; bare?: boolean }) {
  if (bare) return <div className={className}><Steps /></div>
  return (
    <details className={cn('group rounded-2xl border bg-card p-4', className)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
        <Smartphone className="size-4 text-primary" /> Instalar o FINORA no iPhone
        <span className="ml-auto text-xs text-muted-foreground group-open:hidden">ver como</span>
      </summary>
      <div className="mt-4"><Steps /></div>
    </details>
  )
}
