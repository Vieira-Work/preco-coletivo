import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseNfcePage } from './parse.js'

const FIXTURE_PATH = join(
  import.meta.dirname,
  '../../spike/fixtures/35261003843785000233652020000916541001718311.html',
)
const fixtureHtml = readFileSync(FIXTURE_PATH, 'utf8')

describe('parseNfcePage', () => {
  it('parses estabelecimento correctly', () => {
    const result = parseNfcePage(fixtureHtml)
    expect(result.estabelecimento.cnpj).toBe('03843785000233')
    expect(result.estabelecimento.razaoSocial).toContain('COMERCIAL MELHOR')
    expect(result.estabelecimento.endereco).toContain('RUA XAVANTES')
    expect(result.estabelecimento.municipio).toContain('GUARATINGUETA')
    expect(result.estabelecimento.uf).toBe('SP')
  })

  it('parses 5 items with correct first item', () => {
    const result = parseNfcePage(fixtureHtml)
    expect(result.itens).toHaveLength(5)
    const first = result.itens[0]
    expect(first.descricao).toBe('LEITE PARMALAT UHT 1')
    expect(first.codigoInterno).toBe('3999')
    expect(first.quantidade).toBe(1)
    expect(first.unidade).toBe('UN')
    expect(first.valorUnitario).toBe(5.55)
    expect(first.valorTotal).toBe(5.55)
  })

  it('parses valorTotal (valor a pagar)', () => {
    const result = parseNfcePage(fixtureHtml)
    expect(result.valorTotal).toBe(19.79)
  })

  it('parses dataEmissao as ISO 8601', () => {
    const result = parseNfcePage(fixtureHtml)
    expect(result.dataEmissao).toBe('2026-10-26T11:39:25')
  })

  it('parses chaveAcesso as 44-digit string', () => {
    const result = parseNfcePage(fixtureHtml)
    expect(result.chaveAcesso).toBe('35261003843785000233652020000916541001718311')
  })

  it('never extracts the consumer CPF', () => {
    const result = parseNfcePage(fixtureHtml)
    const json = JSON.stringify(result)
    expect(json).not.toContain('15074999731')
    expect(json).not.toContain('150.749.997-31')
  })

  it('throws on garbage HTML', () => {
    expect(() => parseNfcePage('<html><body>garbage</body></html>')).toThrow()
  })

  it('throws on empty string', () => {
    expect(() => parseNfcePage('')).toThrow()
  })

  it('throws on truncated HTML', () => {
    const truncated = fixtureHtml.slice(0, 500)
    expect(() => parseNfcePage(truncated)).toThrow()
  })
})

// Pernambuco (e demais estados no SVRS) devolvem o XML canônico da NF-e com uma
// folha XSL, não uma página HTML como SP/RJ. `parseNfcePage` detecta e despacha.
const PE_XML = readFileSync(
  join(import.meta.dirname, '../../spike/fixtures/26261151632927000185650020002497901002497919.xml'),
  'utf8',
)

describe('parseNfcePage — XML da NF-e (PE)', () => {
  it('extrai estabelecimento do XML', () => {
    const r = parseNfcePage(PE_XML)
    expect(r.estabelecimento.cnpj).toBe('51632927000185')
    expect(r.estabelecimento.razaoSocial).toBe('PORTA LARGA COMERCIO DE ALIMENTOS L')
    expect(r.estabelecimento.uf).toBe('PE')
    expect(r.estabelecimento.municipio).toBe('JABOATAO DOS GUARARAPES')
    expect(r.estabelecimento.endereco).toContain('AVENIDA ARMINDO MOURA')
  })

  it('extrai a chave de acesso do atributo Id', () => {
    expect(parseNfcePage(PE_XML).chaveAcesso).toBe('26261151632927000185650020002497901002497919')
  })

  it('extrai os itens com decimais em ponto (não vírgula BR)', () => {
    const r = parseNfcePage(PE_XML)
    expect(r.itens).toHaveLength(7)
    expect(r.itens[0]).toMatchObject({
      descricao: 'PEDIGREE ADULT 100G',
      quantidade: 1,
      unidade: 'UN',
      valorUnitario: 2.98,
      valorTotal: 2.98,
    })
    // item fracionado (TOMATE KG): qtd 0.455 não pode virar 455
    const tomate = r.itens.find((i) => i.descricao.includes('TOMATE'))
    expect(tomate?.quantidade).toBeCloseTo(0.455)
    expect(tomate?.valorUnitario).toBeCloseTo(9.98)
  })

  it('extrai valor total e data de emissão', () => {
    const r = parseNfcePage(PE_XML)
    expect(r.valorTotal).toBeCloseTo(23.99)
    expect(r.dataEmissao).toBe('2026-11-05T12:45:11')
  })
})
