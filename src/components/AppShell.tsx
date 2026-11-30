import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowLeftRight, Bell, Bot, CalendarDays, CreditCard, Eye, EyeOff, FileText, Gauge, Gift, LayoutDashboard, LogOut, Menu, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plus, Repeat, Settings, Sun, Target, TrendingUp, Wallet } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { TxDialogProvider, useTxDialog } from '@/components/TxDialog'
import { Logo } from '@/components/Logo'
import { computeAlerts, notifySystem } from '@/lib/alerts'
import { Link } from 'react-router-dom'

export const NAV = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/movimentacoes', label: 'Movimentações', icon: ArrowLeftRight },
  { to: '/gastar', label: 'Quanto posso gastar', icon: Gauge },
  { to: '/contas', label: 'Contas e cartões', icon: CreditCard },
  { to: '/orcamentos', label: 'Orçamentos', icon: Wallet },
  { to: '/metas', label: 'Metas', icon: Target },
  { to: '/programados', label: 'Gastos programados', icon: Gift },
  { to: '/assinaturas', label: 'Assinaturas', icon: Repeat },
  { to: '/investimentos', label: 'Investimentos', icon: TrendingUp },
  { to: '/calendario', label: 'Calendário', icon: CalendarDays },
  { to: '/relatorios', label: 'Relatórios', icon: FileText },
  { to: '/assistente', label: 'Assistente', icon: Bot },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

function NavItems({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Menu principal">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to} to={to} end={to === '/'} onClick={onNavigate} title={collapsed ? label : undefined}
          className={({ isActive }) => cn(
            'flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-sidebar-foreground/80 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
            isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
            collapsed && 'justify-center px-0',
          )}
        >
          <Icon className="size-[18px] shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
        </NavLink>
      ))}
    </nav>
  )
}

function AlertsBell() {
  const { data } = useStore()
  const [open, setOpen] = useState(false)
  const alerts = useMemo(() => (data ? computeAlerts(data) : []), [data])
  useEffect(() => { if (data) notifySystem(alerts, !!data.profile.settings.systemNotifications) }, [alerts]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = alerts.filter((a) => a.level !== 'info').length
  return (
    <>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label={`Avisos${n ? `: ${n}` : ''}`} className="relative">
        <Bell />{n > 0 && <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-negative text-[10px] font-bold text-white">{n > 9 ? '9+' : n}</span>}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full max-w-sm overflow-y-auto p-4">
          <SheetHeader className="px-0"><SheetTitle>Avisos</SheetTitle></SheetHeader>
          {!alerts.length ? <p className="text-sm text-muted-foreground">Tudo em dia. Nenhum aviso agora. ✓</p> : (
            <ul className="grid gap-2">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link to={a.to} onClick={() => setOpen(false)} className={cn('block rounded-xl border p-3 text-sm hover:bg-muted', a.level === 'alta' && 'border-negative/30', a.level === 'media' && 'border-warning/40')}>
                    <p className="font-medium">{a.title}</p><p className="text-xs text-muted-foreground">{a.text}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link to="/configuracoes" onClick={() => setOpen(false)} className="mt-4 block text-xs text-primary hover:underline">Escolher quais avisos receber</Link>
        </SheetContent>
      </Sheet>
    </>
  )
}

function TopActions() {
  const { hidden, toggleHidden } = useStore()
  const { theme, setTheme } = useTheme()
  const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <div className="flex items-center gap-1">
      <AlertsBell />
      <Button variant="ghost" size="icon" onClick={toggleHidden} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} title={hidden ? 'Mostrar valores' : 'Ocultar valores'}>
        {hidden ? <EyeOff /> : <Eye />}
      </Button>
      <Button variant="ghost" size="icon" onClick={() => setTheme(next)} aria-label="Trocar tema" title={`Tema: ${theme === 'system' ? 'automático' : theme === 'dark' ? 'escuro' : 'claro'}`}>
        <ThemeIcon />
      </Button>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  const { mode, exitDemo, signOut, data } = useStore()
  const { openQuick } = useTxDialog()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('finora:menu') === '1')
  const [more, setMore] = useState(false)
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !el.closest('input,textarea,select,[contenteditable]') && !document.querySelector('[role="dialog"]')) { e.preventDefault(); openQuick() }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [openQuick])
  const toggle = () => setCollapsed((c) => { localStorage.setItem('finora:menu', c ? '0' : '1'); return !c })

  return (
    <div className="min-h-dvh bg-background">
      {/* menu lateral (computador) */}
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden flex-col border-r bg-sidebar px-3 py-4 transition-[width] duration-200 md:flex', collapsed ? 'w-[68px]' : 'w-60')}>
        <div className={cn('mb-6 flex items-center px-1', collapsed ? 'justify-center' : 'justify-between')}>
          <Logo compact={collapsed} />
          {!collapsed && <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label="Recolher menu"><PanelLeftClose /></Button>}
        </div>
        <Button onClick={openQuick} className={cn('mb-4', collapsed && 'px-0')} title="Registrar (atalho: N)"><Plus />{!collapsed && 'Registrar'}</Button>
        <div className="flex-1 overflow-y-auto"><NavItems collapsed={collapsed} /></div>
        {collapsed && <Button variant="ghost" size="icon-sm" className="mx-auto mb-2" onClick={toggle} aria-label="Expandir menu"><PanelLeftOpen /></Button>}
        <button onClick={signOut} className={cn('mt-2 flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent', collapsed && 'justify-center px-0')} title="Sair">
          <LogOut className="size-[18px]" />{!collapsed && (mode === 'demo' ? 'Sair da demonstração' : 'Sair')}
        </button>
      </aside>

      <div className={cn('transition-[padding] duration-200', collapsed ? 'md:pl-[68px]' : 'md:pl-60')}>
        {mode === 'demo' && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-accent px-4 py-2 text-center text-xs text-accent-foreground safe-top">
            <span><b>Modo demonstração</b> — dados fictícios, nada é salvo na sua conta.</span>
            <button className="font-semibold underline underline-offset-2" onClick={exitDemo}>Usar com meus dados</button>
          </div>
        )}
        <header className={cn('sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b bg-background/80 px-4 backdrop-blur-md md:px-8', mode !== 'demo' && 'safe-top box-content')}>
          <div className="md:hidden"><Logo /></div>
          <span className="hidden text-sm text-muted-foreground md:block">{data?.profile.display_name ? `Olá, ${data.profile.display_name.split(' ')[0]}` : ''}</span>
          <TopActions />
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 md:px-8 md:pb-12 animate-in fade-in-0 duration-300" key={loc.pathname}>{children}</main>
      </div>

      {/* barra inferior (celular) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 backdrop-blur-md safe-bottom md:hidden" aria-label="Atalhos">
        {[NAV[0], NAV[1]].map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground', isActive && 'text-primary')}>
            <Icon className="size-5" />{label === 'Movimentações' ? 'Extrato' : 'Início'}
          </NavLink>
        ))}
        <div className="flex items-center justify-center">
          <button onClick={openQuick} className="-mt-5 flex size-13 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 active:scale-95" aria-label="Registrar movimentação"><Plus className="size-6" /></button>
        </div>
        <NavLink to="/gastar" className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground', isActive && 'text-primary')}><Gauge className="size-5" />Gastar</NavLink>
        <button onClick={() => setMore(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground"><Menu className="size-5" />Mais</button>
      </nav>
      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl px-4 pb-8">
          <SheetHeader><SheetTitle>Menu</SheetTitle></SheetHeader>
          <NavItems onNavigate={() => setMore(false)} />
          <button onClick={() => { setMore(false); signOut() }} className="mt-2 flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-muted-foreground"><LogOut className="size-[18px]" />{mode === 'demo' ? 'Sair da demonstração' : 'Sair'}</button>
        </SheetContent>
      </Sheet>
    </div>
  )
}

export function AppShell() {
  return (
    <TxDialogProvider>
      <Shell><Outlet /></Shell>
    </TxDialogProvider>
  )
}
