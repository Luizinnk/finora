import { createClient } from '@supabase/supabase-js'

// A chave "publishable" do Supabase é feita para ficar no navegador: ela só permite o que as
// regras de Row Level Security deixam (cada usuário vê apenas os próprios dados).
// Chaves secretas (service role) nunca ficam no app.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://gxildxfyiawegjqesdyq.supabase.co'
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_nRCN24gPf4E2n-3ntAlnxQ_xRsDhZgk'

// Lido antes de o cliente limpar o endereço: o link de "Esqueci minha senha" chega com type=recovery.
export const OPENED_FROM_RECOVERY_LINK =
  typeof location !== 'undefined' && /access_token=/.test(location.hash) && /(^|[#&])type=recovery(&|$)/.test(location.hash)

// Fluxo "implicit": os links do e-mail (confirmação e nova senha) funcionam em qualquer navegador,
// inclusive o navegador interno do app do Gmail no iPhone. No fluxo "pkce" eles só funcionariam
// no mesmo navegador em que o pedido foi feito.
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
})
