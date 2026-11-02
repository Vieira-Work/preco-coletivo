import { describe, expect, it } from 'vitest'
import { ESTADOS, estadoPorSigla, nomeDoEstado, joinMunicipios } from './estados'

describe('estados brasileiros', () => {
  it('cobre os 27 estados com código, sigla e nome únicos', () => {
    expect(ESTADOS).toHaveLength(27)
    expect(new Set(ESTADOS.map(e => e.sigla)).size).toBe(27)
    expect(new Set(ESTADOS.map(e => e.codigo)).size).toBe(27)
    expect(estadoPorSigla('SP')?.codigo).toBe('35')
    expect(estadoPorSigla('RJ')?.codigo).toBe('33')
  })
  it('resolve o nome a partir da sigla e tem fallback para a própria sigla', () => {
    expect(nomeDoEstado('SP')).toBe('São Paulo')
    expect(nomeDoEstado('MG')).toBe('Minas Gerais')
    expect(nomeDoEstado('ZZ')).toBe('ZZ')
  })
  it('associa o nome do município à geometria pelo codarea sem mutar a entrada', () => {
    const geo = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { codarea: '3304557' }, geometry: { type: 'Point', coordinates: [0, 0] } },
      { type: 'Feature', properties: { codarea: '3300100' }, geometry: { type: 'Point', coordinates: [1, 1] } },
    ] } as const
    const nomes = joinMunicipios(geo as never, [{ id: 3304557, nome: 'Rio de Janeiro' }, { id: 3300100, nome: 'Angra dos Reis' }])
    expect(nomes.features.map(f => f.properties?.nome)).toEqual(['Rio de Janeiro', 'Angra dos Reis'])
    expect((geo.features[0]!.properties as Record<string, unknown>).nome).toBeUndefined()
  })
  it('deixa nome vazio quando o codarea não tem correspondência', () => {
    const geo = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { codarea: '9999999' }, geometry: { type: 'Point', coordinates: [0, 0] } },
    ] }
    expect(joinMunicipios(geo as never, [{ id: 3304557, nome: 'Rio de Janeiro' }]).features[0]!.properties?.nome).toBe('')
  })
})
