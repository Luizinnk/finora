// Lembretes com o app fechado (Web Push). A chave pública é feita para ficar no app;
// a privada fica guardada no servidor (Vault do Supabase).
import { supabase } from './supabase'

export const VAPID_PUBLIC = 'BBA1aRp9Jh_OqoFGGtH139Pon0CeH3j2QQnX08pBqOXFyTPbp7SVzevITwZyVbX2QFXXyeYSo-OTr_cbjJDYvuU'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const keyBytes = (b64: string) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}
const b64u = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '')

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('Abra o FINORA pelo endereço publicado (ou pelo ícone na tela de início) e tente de novo.')
  return navigator.serviceWorker.ready
}

/** Este aparelho já está recebendo lembretes? */
export async function pushActive() {
  if (!pushSupported()) return false
  const reg = await navigator.serviceWorker.getRegistration()
  return !!(reg && Notification.permission === 'granted' && (await reg.pushManager.getSubscription()))
}

/** Pede permissão, cria a inscrição de push e registra este aparelho na conta. */
export async function enablePush() {
  if (!pushSupported()) throw new Error('Este navegador não recebe notificações.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Permissão negada. Libere as notificações do FINORA nos ajustes do aparelho.')
  const reg = await registration()
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) })
  const { error } = await supabase.rpc('registrar_push', {
    p_endpoint: sub.endpoint, p_p256dh: b64u(sub.getKey('p256dh')), p_auth: b64u(sub.getKey('auth')), p_user_agent: navigator.userAgent,
  })
  if (error) throw new Error(error.message)
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

/** Pede ao servidor uma notificação de teste para os aparelhos desta conta. */
export async function testPush() {
  const { data, error } = await supabase.functions.invoke('lembretes', { body: { mode: 'teste' } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(body?.erro || 'Não foi possível enviar o teste agora.')
  }
  const ok = (data?.aparelhos ?? []).some((a: { status: number }) => a.status >= 200 && a.status < 300)
  if (!ok) throw new Error('O serviço de notificações não aceitou o envio. Desative e ative de novo.')
}
