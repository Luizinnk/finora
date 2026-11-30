// Leitor de notificações bancárias (Registro automático).
// Roda no aparelho/navegador sempre que possível; o servidor usa o mesmo código.
// Regra de ouro: na dúvida, NÃO registra. Nunca inventa valor, data ou destinatário.
import { norm, parseMoney } from './format'
import type { PayMethod } from './types'

export type NotifKind = 'pix_enviado' | 'pix_recebido' | 'compra_cartao' | 'compra_debito' | 'pagamento' | 'deposito' | 'transferencia_enviada' | 'transferencia_recebida' | 'estorno'
export type NotifStatus = 'confirmada' | 'recusada' | 'agendada' | 'pendente'

export interface ParsedNotification {
  ok: boolean
  /** Por que não virou movimentação (quando ok = false). */
  ignored?: string
  bank: string | null
  amount: number | null
  direction: 'entrada' | 'saida' | null
  kind: NotifKind | null
  method: PayMethod | null
  counterpart: string | null
  installments: number | null
  status: NotifStatus
}

/** Bancos que o app complementar pode monitorar (pacote Android → nome). Formatos ainda NÃO validados com notificações reais. */
export const BANKS: { id: string; name: string; packages: string[]; words: string[] }[] = [
  { id: 'nubank', name: 'Nubank', packages: ['com.nu.production'], words: ['nubank', 'nu '] },
  { id: 'inter', name: 'Inter', packages: ['br.com.intermedium'], words: ['inter'] },
  { id: 'itau', name: 'Itaú', packages: ['com.itau', 'com.itau.iti'], words: ['itau', 'iti'] },
  { id: 'bb', name: 'Banco do Brasil', packages: ['br.com.bb.android'], words: ['banco do brasil', 'bb '] },
  { id: 'bradesco', name: 'Bradesco', packages: ['com.bradesco'], words: ['bradesco'] },
  { id: 'santander', name: 'Santander', packages: ['com.santander.app'], words: ['santander'] },
  { id: 'caixa', name: 'Caixa', packages: ['br.com.gabba.Caixa', 'br.gov.caixa.tem'], words: ['caixa'] },
  { id: 'picpay', name: 'PicPay', packages: ['com.picpay'], words: ['picpay'] },
  { id: 'mercadopago', name: 'Mercado Pago', packages: ['com.mercadopago.wallet'], words: ['mercado pago'] },
  { id: 'c6', name: 'C6 Bank', packages: ['com.c6bank.app'], words: ['c6'] },
]

export function bankFrom(pkgOrName?: string | null, text = ''): string | null {
  if (pkgOrName) {
    const b = BANKS.find((x) => x.packages.includes(pkgOrName) || norm(x.name) === norm(pkgOrName) || x.id === pkgOrName)
    if (b) return b.name
  }
  const t = ` ${norm(text)} `
  return BANKS.find((x) => x.words.some((w) => t.includes(` ${w.trim()} `)))?.name ?? null
}

// Textos que NUNCA devem ser lidos nem guardados (códigos, senhas, mensagens).
const SENSITIVE = /(c[oó]digo|token|senha|\botp\b|verifica[cç][aã]o|autentica[cç][aã]o|chave de acesso|\blogin\b|nova mensagem|mensagem de)/i
const DECLINED = /(recusad|negad|n[aã]o aprovad|n[aã]o autorizad|cancelad|bloquead|falhou|n[aã]o foi conclu|n[aã]o realizad|sem saldo|saldo insuficiente)/i
const SCHEDULED = /(agendad|programad|ser[aá] (pag|debitad|realizad)|vence (hoje|amanh)|vencimento|lembrete|fatura (fecha|vence|dispon))/i
const PENDING = /(em an[aá]lise|aguardando|pendente|em processamento|processando|pr[eé]-autoriza)/i

const MONEY = /R\$\s?-?\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+(?:\.\d{2})?)/i

const clean = (s: string) => s.replace(/[*_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.,;:!]+$/, '').slice(0, 80)

function counterpartOf(text: string, kind: NotifKind | null) {
  const pats: RegExp[] = kind === 'compra_cartao' || kind === 'compra_debito'
    ? [/\b(?:em|no|na|com)\s+([A-Z0-9][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|para o cart|com o cart|no cart)|[,.\n]|$)/]
    : kind === 'pix_recebido' || kind === 'transferencia_recebida' || kind === 'deposito' || kind === 'estorno'
      ? [/\b(?:de|do|da)\s+([A-ZÀ-Úa-zà-ú][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|na sua|para sua)|[,.\n]|$)/]
      : [/\bpara\s+([A-ZÀ-Úa-zà-ú0-9][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|com sucesso)|[,.\n]|$)/]
  for (const re of pats) {
    const m = text.match(re)
    if (m && !/^(r\$|\d)/i.test(m[1].trim())) return clean(m[1])
  }
  return null
}

export function parseNotification(text: string, bankHint?: string | null): ParsedNotification {
  const raw = String(text ?? '').slice(0, 600)
  const t = norm(raw)
  const base: ParsedNotification = { ok: false, bank: bankFrom(bankHint, raw), amount: null, direction: null, kind: null, method: null, counterpart: null, installments: null, status: 'confirmada' }
  if (!raw.trim()) return { ...base, ignored: 'vazia' }
  if (SENSITIVE.test(raw)) return { ...base, ignored: 'sensível (código, senha ou mensagem): descartada sem guardar' }

  const m = raw.match(MONEY)
  const amount = m ? parseMoney(m[1]) : null
  if (!amount || !(amount > 0)) return { ...base, ignored: 'sem valor em reais' }

  let kind: NotifKind | null = null
  if (/(estorno|estornad|reembols|devolu[cç][aã]o|devolvid|cr[eé]dito de compra cancelada)/.test(t)) kind = 'estorno'
  else if (/pix/.test(t) && /(recebeu|recebido|recebida|caiu|chegou|entrou)/.test(t)) kind = 'pix_recebido'
  else if (/pix/.test(t) && /(enviou|enviado|fez um pix|pix feito|pix realizado|transferiu|pagou|pix de .* para|pagamento via pix)/.test(t)) kind = 'pix_enviado'
  else if (/(transferencia|ted|doc)/.test(t) && /(recebeu|recebida|recebido|caiu|entrou)/.test(t)) kind = 'transferencia_recebida'
  else if (/(transferencia|ted|doc)/.test(t) && /(enviou|enviada|realizada|feita|transferiu)/.test(t)) kind = 'transferencia_enviada'
  else if (/(deposito|depositado|salario|credito em conta|credito recebido|voce recebeu)/.test(t)) kind = 'deposito'
  else if (/(compra|aprovad)/.test(t) && /debito/.test(t)) kind = 'compra_debito'
  else if (/(compra|aprovad|cartao|credito)/.test(t)) kind = 'compra_cartao'
  else if (/(pagamento|pagou|boleto|conta paga|debito automatico)/.test(t)) kind = 'pagamento'
  if (!kind) return { ...base, amount, ignored: 'não parece uma movimentação' }

  const status: NotifStatus = DECLINED.test(raw) ? 'recusada' : SCHEDULED.test(raw) ? 'agendada' : PENDING.test(raw) ? 'pendente' : 'confirmada'
  const direction = kind === 'pix_recebido' || kind === 'transferencia_recebida' || kind === 'deposito' || kind === 'estorno' ? 'entrada' : 'saida'
  const method: PayMethod = kind.startsWith('pix') ? 'pix' : kind === 'compra_cartao' ? 'credito' : kind === 'compra_debito' ? 'debito'
    : kind.startsWith('transferencia') ? 'transferencia' : /boleto/.test(t) ? 'boleto' : kind === 'deposito' ? 'transferencia' : 'outro'
  const inst = raw.match(/(?:em|parcelad[oa] em)\s+(\d{1,2})\s?(?:x|vezes|parcelas)/i)
  const installments = inst ? Math.min(48, Math.max(1, +inst[1])) : null
  const out: ParsedNotification = { ...base, amount, direction, kind, method, counterpart: counterpartOf(raw, kind), installments, status }
  if (status === 'recusada') return { ...out, ignored: 'compra recusada: não conta como gasto' }
  if (status === 'agendada') return { ...out, ignored: 'agendamento ou lembrete: só conta quando for pago' }
  if (status === 'pendente') return { ...out, ignored: 'ainda pendente/em análise' }
  return { ...out, ok: true }
}

/** Descrição que vai para o extrato. */
export function describe(p: ParsedNotification) {
  const who = p.counterpart ? ` ${p.counterpart}` : ''
  switch (p.kind) {
    case 'pix_enviado': return `Pix enviado${who ? ` para${who}` : ''}`
    case 'pix_recebido': return `Pix recebido${who ? ` de${who}` : ''}`
    case 'transferencia_enviada': return `Transferência enviada${who ? ` para${who}` : ''}`
    case 'transferencia_recebida': return `Transferência recebida${who ? ` de${who}` : ''}`
    case 'deposito': return `Depósito${who ? ` de${who}` : ''}`
    case 'estorno': return `Estorno${who ? ` de${who}` : ''}`
    case 'compra_cartao': case 'compra_debito': return p.counterpart ?? 'Compra no cartão'
    default: return p.counterpart ? `Pagamento${who}` : 'Pagamento'
  }
}

/** Chave estável para não registrar a mesma notificação duas vezes (mesmo banco, valor, sentido, destinatário e minuto). */
export function fingerprintKey(p: Pick<ParsedNotification, 'bank' | 'direction' | 'amount' | 'counterpart'>, occurredAt: string) {
  return [norm(p.bank ?? ''), p.direction ?? '', (p.amount ?? 0).toFixed(2), norm(p.counterpart ?? ''), occurredAt.slice(0, 16)].join('|')
}
