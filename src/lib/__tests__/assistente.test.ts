import { describe, expect, it } from 'vitest'
import { ask } from '../assistant'
import { buildDemo } from '../demo'

describe('assistente', () => {
  const d = buildDemo('2026-11-20')
  it('responde perguntas do dia a dia com os dados', () => {
    expect(ask('Quanto gastei com comida neste mês?', d, '2026-11-20').title).toMatch(/alimentacao/)
    expect(ask('Quanto dinheiro tenho em todos os bancos?', d, '2026-11-20').title).toMatch(/Você tem R\$/)
    expect(ask('Como estará meu dinheiro no próximo mês?', d, '2026-11-20').title).toMatch(/próximo mês/)
    expect(ask('Posso comprar algo de R$ 500?', d, '2026-11-20').lines.length).toBeGreaterThan(0)
  })
})
