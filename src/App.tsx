import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useStore } from '@/lib/store'
import { AppShell } from '@/components/AppShell'
import { Mark } from '@/components/Logo'
import { Spinner } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Login, NewPassword } from '@/pages/Login'
import { Onboarding } from '@/pages/Onboarding'
import { Overview } from '@/pages/Overview'
import { Extrato } from '@/pages/Extrato'
import { Spend } from '@/pages/Spend'
import { Accounts } from '@/pages/Accounts'
import { Budgets } from '@/pages/Budgets'
import { Goals } from '@/pages/Goals'
import { Planned } from '@/pages/Planned'
import { Planning } from '@/pages/Planning'
import { Debts } from '@/pages/Debts'
import { Prevention } from '@/pages/Prevention'
import { Attention } from '@/pages/Attention'
import { Automations } from '@/pages/Automations'
import { Subscriptions } from '@/pages/Subscriptions'
import { Investments } from '@/pages/Investments'
import { Calendar } from '@/pages/Calendar'
import { Reports } from '@/pages/Reports'
import { Assistant } from '@/pages/Assistant'
import { Settings } from '@/pages/Settings'

function Splash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <Mark className="size-12 animate-pulse" />
      <Spinner />
    </div>
  )
}

export default function App() {
  const { status, error, data, mode, reload, signOut, recovering } = useStore()
  if (recovering) return <NewPassword />
  if (status === 'loading') return <Splash />
  if (status === 'signed-out') return <Login />
  if (status === 'error' || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <Mark className="size-10" />
        <p className="font-medium">Não foi possível carregar seus dados.</p>
        <p className="max-w-sm text-sm text-muted-foreground">{error}</p>
        <div className="flex gap-2"><Button onClick={reload}><RefreshCw /> Tentar de novo</Button><Button variant="ghost" onClick={signOut}>Sair</Button></div>
      </div>
    )
  }
  if (mode === 'real' && !data.profile.onboarded) return <Onboarding />
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Overview />} />
          <Route path="extrato" element={<Extrato />} />
          <Route path="movimentacoes" element={<Navigate to="/extrato" replace />} />
          <Route path="gastar" element={<Spend />} />
          <Route path="contas" element={<Accounts />} />
          <Route path="orcamentos" element={<Budgets />} />
          <Route path="metas" element={<Goals />} />
          <Route path="programados" element={<Planned />} />
          <Route path="planejamento" element={<Planning />} />
          <Route path="dividas" element={<Debts />} />
          <Route path="prevencao" element={<Prevention />} />
          <Route path="atencao" element={<Attention />} />
          <Route path="automacoes" element={<Automations />} />
          <Route path="assinaturas" element={<Subscriptions />} />
          <Route path="investimentos" element={<Investments />} />
          <Route path="calendario" element={<Calendar />} />
          <Route path="relatorios" element={<Reports />} />
          <Route path="assistente" element={<Assistant />} />
          <Route path="configuracoes" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
