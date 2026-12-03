import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** Se uma tela falhar, mostra como continuar em vez de deixar o app em branco. Os dados ficam no servidor. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error('FINORA:', error) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-lg font-semibold">Algo deu errado nesta tela</p>
        <p className="max-w-sm text-sm text-muted-foreground">Seus dados continuam guardados. Recarregue para continuar.</p>
        <Button size="lg" onClick={() => location.reload()}>Recarregar</Button>
        <Button variant="ghost" onClick={() => { location.hash = '#/'; location.reload() }}>Ir para o início</Button>
        <p className="max-w-sm text-xs break-words text-muted-foreground">Detalhe: {this.state.error.message}</p>
      </div>
    )
  }
}
