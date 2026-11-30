import { describe, expect, it } from 'vitest'
import { parseNatural } from '../nlp'
import { buildDemo } from '../demo'

describe('registro por texto', () => {
  const d = buildDemo('2026-11-20')
  it('exemplos do dia a dia', () => {
    expect(parseNatural('Gastei 30 reais no mercado', d)).toMatchObject({ type: 'despesa', amount: 30 })
    expect(parseNatural('Recebi 800 reais de um cliente', d)).toMatchObject({ type: 'receita', amount: 800 })
    const tv = parseNatural('Comprei uma televisão em 10 parcelas de 200 reais', d)
    expect(tv).toMatchObject({ type: 'despesa', installments: 10, amount: 2000 })
  })
})
