import { createClient } from '@supabase/supabase-js'

// A chave "publishable" do Supabase é feita para ficar no navegador: ela só permite o que as
// regras de Row Level Security deixam (cada usuário vê apenas os próprios dados).
// Chaves secretas (service role) nunca ficam no app.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://gxildxfyiawegjqesdyq.supabase.co'
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_nRCN24gPf4E2n-3ntAlnxQ_xRsDhZgk'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})
