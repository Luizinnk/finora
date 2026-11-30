import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from '@/lib/theme'
import { StoreProvider } from '@/lib/store'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <StoreProvider>
        <TooltipProvider>
          <App />
          <Toaster position="top-center" richColors closeButton />
        </TooltipProvider>
      </StoreProvider>
    </ThemeProvider>
  </StrictMode>,
)
