import { describe, expect, it } from 'vitest'
import { cityKey, cityCounts, chronological, priceChange, resultsForState } from './exploration'

describe('geographic coverage and price history', () => {
  it('matches municipality names without accents, case or extra spaces', () => {
    expect(cityKey('  SÃO   PAULO ')).toBe(cityKey('São Paulo'))
    expect(cityKey('São José dos Campos')).not.toBe(cityKey('São José do Rio Preto'))
  })
  it('counts observations per municipality without averaging different products', () => {
    const item = { descricao: 'Leite', estabelecimentoRazaoSocial: 'Mercado', municipio: 'SÃO PAULO', uf: 'SP', historico: [{ data: '2026-10-20', valorUnitario: 5 }] }
    expect(cityCounts([item, { ...item, descricao: 'Café', municipio: 'São Paulo' }, { ...item, municipio: '' }])).toEqual({ 'sao paulo': 2 })
  })
  it('sorts observations by time without mutating input and removes invalid values', () => {
    const points = [{ data: '2026-10-24', valorUnitario: 5 }, { data: 'invalid', valorUnitario: 9 }, { data: '2026-10-20', valorUnitario: 10 }]
    expect(chronological(points).map(p => p.valorUnitario)).toEqual([10, 5])
    expect(points[0]!.valorUnitario).toBe(5)
  })
  it('calculates change from first to last observation regardless of input order', () => {
    expect(priceChange([{ data: '2026-10-24', valorUnitario: 5 }, { data: '2026-10-20', valorUnitario: 10 }])).toBe(-50)
  })
  it('does not invent a trend with one observation or divide by zero', () => {
    expect(priceChange([{ data: '2026-10-24', valorUnitario: 5 }])).toBeNull()
    expect(priceChange([{ data: '2026-10-20', valorUnitario: 0 }, { data: '2026-10-24', valorUnitario: 5 }])).toBeNull()
  })
})

 it('keeps same-name municipalities in different states separate', () => {
   const item = { descricao: 'Leite', estabelecimentoRazaoSocial: 'Mercado', municipio: 'Bom Jesus', uf: 'SP', historico: [{ data: '2026-10-20', valorUnitario: 5 }] }
   const results = [item, { ...item, uf: 'RJ', historico: [...item.historico, ...item.historico] }]
   expect(cityCounts(resultsForState(results, 'RJ'))).toEqual({ 'bom jesus': 2 })
   expect(resultsForState(results, 'SP')).toEqual([item])
   expect(resultsForState(results, 'MG')).toEqual([])
 })
