import { describe, expect, it } from 'vitest'
import { describe as describeNotif, fingerprintKey, parseNotification } from '../notify-parser'
import { billMatches, findMatch, transferPairs } from '../reconcile'
import { parseRuleSentence, suggestCategory, containsPattern } from '../categorize'
import { reviewItems } from '../review'
import { account, catId, dataset, tx } from './helpers'

// Exemplos ilustrativos (não são cópias de notificações reais de cada banco).
describe('leitor de notificações', () => {
  it('Pix enviado', () => {
    const p = parseNotification('Você fez um Pix de R$ 45,00 para João.', 'com.nu.production')
    expect(p).toMatchObject({ ok: true, bank: 'Nubank', amount: 45, direction: 'saida', kind: 'pix_enviado', method: 'pix', counterpart: 'João' })
    expect(describeNotif(p)).toBe('Pix enviado para João')
  })
  it('Pix recebido', () => {
    expect(parseNotification('Pix recebido! Você recebeu R$ 800,00 de Maria Silva')).toMatchObject({ ok: true, amount: 800, direction: 'entrada', kind: 'pix_recebido', counterpart: 'Maria Silva' })
  })
  it('compra no cartão com estabelecimento', () => {
    const p = parseNotification('Compra aprovada no cartão final 1234 no valor de R$ 23,90 em IFOOD *RESTAURANTE')
    expect(p).toMatchObject({ ok: true, amount: 23.9, kind: 'compra_cartao', method: 'credito' })
    expect(p.counterpart).toMatch(/IFOOD/)
  })
  it('valor com milhar e parcelas', () => {
    expect(parseNotification('Compra de R$ 1.234,56 em 10x no cartão em MAGALU')).toMatchObject({ ok: true, amount: 1234.56, installments: 10 })
  })
  it('estorno entra como dinheiro de volta', () => {
    expect(parseNotification('Estorno de R$ 30,00 da compra em LOJA X')).toMatchObject({ ok: true, direction: 'entrada', kind: 'estorno' })
  })
  it('compra recusada NÃO conta', () => {
    const p = parseNotification('Compra recusada: R$ 50,00 em LOJA X. Saldo insuficiente.')
    expect(p.ok).toBe(false)
    expect(p.status).toBe('recusada')
  })
  it('agendamento e pendência NÃO contam como pagos', () => {
    expect(parseNotification('Pagamento agendado de R$ 120,00 para 10/12').ok).toBe(false)
    expect(parseNotification('Seu Pix de R$ 60,00 para Ana está em análise').ok).toBe(false)
  })
  it('códigos e senhas são descartados sem leitura', () => {
    const p = parseNotification('Seu código de verificação é 123456. Não compartilhe. Valor R$ 10,00')
    expect(p.ok).toBe(false)
    expect(p.amount).toBeNull()
    expect(p.ignored).toMatch(/sensível/)
  })
  it('mensagem sem valor é ignorada (não inventa)', () => {
    expect(parseNotification('Seu cartão novo chegou!').ok).toBe(false)
  })
  it('a mesma notificação gera a mesma chave (evita duplicar na sincronização)', () => {
    const p = parseNotification('Você fez um Pix de R$ 45,00 para João.', 'Nubank')
    expect(fingerprintKey(p, '2026-11-20T12:41:10')).toBe(fingerprintKey(p, '2026-11-20T12:41:55'))
    expect(fingerprintKey(p, '2026-11-20T12:41:10')).not.toBe(fingerprintKey(p, '2026-11-20T12:42:10'))
  })
})

describe('conciliação entre fontes', () => {
  const a = account('Nubank', 1000)
  it('extrato confirma a movimentação que veio da notificação (não duplica)', () => {
    const n = tx({ type: 'despesa', amount: 45, date: '2026-11-20', account_id: a.id, description: 'Pix enviado para João', source: 'notificacao' })
    const m = findMatch({ type: 'despesa', amount: 45, date: '2026-11-20', account_id: a.id, description: 'PIX TRANSF JOAO SILVA', source: 'importacao' }, [n])
    expect(m?.id).toBe(n.id)
  })
  it('duas compras iguais vindas do mesmo extrato continuam sendo duas', () => {
    const first = tx({ type: 'despesa', amount: 8, date: '2026-11-20', account_id: a.id, description: 'CAFE', source: 'importacao', confirmed_by: 'extrato' })
    expect(findMatch({ type: 'despesa', amount: 8, date: '2026-11-20', account_id: a.id, description: 'CAFE', source: 'importacao' }, [first])).toBeNull()
  })
  it('valor diferente ou conta diferente não casa', () => {
    const b = account('Inter')
    const x = tx({ type: 'despesa', amount: 45, date: '2026-11-20', account_id: a.id, description: 'Mercado' })
    expect(findMatch({ type: 'despesa', amount: 46, date: '2026-11-20', account_id: a.id, description: 'Mercado' }, [x])).toBeNull()
    expect(findMatch({ type: 'despesa', amount: 45, date: '2026-11-20', account_id: b.id, description: 'Mercado' }, [x])).toBeNull()
  })
  it('liga o pagamento à conta que estava a pagar', () => {
    const d = dataset({ accounts: [a] })
    const bill = tx({ type: 'despesa', amount: 180, date: '2026-11-10', status: 'pendente', description: 'Conta de luz Enel', account_id: a.id })
    const paid = tx({ type: 'despesa', amount: 180, date: '2026-11-11', description: 'ENEL DISTRIBUICAO', account_id: a.id, source: 'importacao' })
    d.transactions = [bill, paid]
    expect(billMatches(d)).toEqual([{ bill, paid, exact: true }])
  })
  it('sugere juntar saída + entrada entre contas próprias como transferência', () => {
    const b = account('Inter')
    const d = dataset({ accounts: [a, b] })
    const o = tx({ type: 'despesa', amount: 500, date: '2026-11-10', account_id: a.id, description: 'Pix enviado para Luiz' })
    const i = tx({ type: 'receita', amount: 500, date: '2026-11-10', account_id: b.id, description: 'Pix recebido de Luiz' })
    d.transactions = [o, i]
    expect(transferPairs(d)).toHaveLength(1)
  })
})

describe('regras automáticas', () => {
  it('entende a frase e aplica nas próximas', () => {
    const d = dataset()
    const r = parseRuleSentence('Sempre que eu comprar no iFood, colocar na categoria Alimentação', d.categories)
    expect(r).toMatchObject({ term: 'iFood', categoryName: 'Alimentação' })
    d.rules = [{ id: 'r', pattern: containsPattern(r!.term), category_id: catId(d.categories, 'Alimentação'), hits: 1 }]
    expect(suggestCategory('IFOOD *PIZZARIA BELLA', 'despesa', d)).toBe(catId(d.categories, 'Alimentação'))
  })
  it('aceita subcategoria', () => {
    const d = dataset()
    expect(parseRuleSentence('Quando aparecer Smart Fit, coloque em Academia', d.categories)?.categoryId).toBe(catId(d.categories, 'Saúde › Academia'))
  })
})

describe('central de revisão', () => {
  it('mostra só exceções e respeita o "ignorar"', () => {
    const a = account('Conta')
    const d = dataset({ accounts: [a] })
    const auto = tx({ type: 'despesa', amount: 45, date: '2026-11-19', account_id: a.id, description: 'Pix enviado para João', needs_review: true, review_reason: 'Categoria desconhecida', source: 'notificacao' })
    const ok = tx({ type: 'despesa', amount: 30, date: '2026-11-19', account_id: a.id, description: 'Uber', category_id: catId(d.categories, 'Transporte') })
    d.transactions = [auto, ok]
    const items = reviewItems(d, '2026-11-20')
    expect(items.map((i) => i.kind)).toEqual(['revisar'])
    d.profile.settings.reviewIgnored = [items[0].key]
    expect(reviewItems(d, '2026-11-20')).toHaveLength(0)
  })
})
