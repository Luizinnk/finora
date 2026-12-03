import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from '@/lib/theme'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { StoreProvider } from '@/lib/store'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { registerSW } from 'virtual:pwa-register'

// quando sai uma versão nova, o app recarrega sozinho (no iPhone ficava preso na versão antiga)
registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <StoreProvider>
        <TooltipProvider>
          <ErrorBoundary><App /></ErrorBoundary>
          <Toaster position="top-center" richColors closeButton mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 12px)', left: 16, right: 16 }} />
        </TooltipProvider>
      </StoreProvider>
    </ThemeProvider>
  </StrictMode>,
)
