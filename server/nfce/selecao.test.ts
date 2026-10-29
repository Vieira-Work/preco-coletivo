import { describe, expect, it } from 'vitest'
import type { NfceData } from '../../shared/nfce/parse'
import { filterItens } from './selecao'

const item = (descricao: string, valor: number): NfceData['itens'][number] => ({
  descricao,
  codigoInterno: descricao,
  quantidade: 1,
  unidade: 'UN',
  valorUnitario: valor,
  valorTotal: valor,
})

const data2itens: NfceData = {
  chaveAcesso: '33261010988303000380650030003311521446992329',
  estabelecimento: { cnpj: '1', razaoSocial: 'Loja', endereco: 'Rua', municipio: 'RJ', uf: 'RJ' },
  itens: [item('ARROZ', 10), item('FEIJAO', 8)],
  valorTotal: 18,
  dataEmissao: '2026-10-27T06:24:47',
}

describe('filterItens', () => {
  it('remove os itens nos índices informados', () => {
    const out = filterItens(data2itens, [0])
    expect(out.itens).toHaveLength(1)
    expect(out.itens[0]).toEqual(data2itens.itens[1])
  })

  it('ignora índices fora de faixa, negativos e repetidos', () => {
    expect(filterItens(data2itens, [5, -1, 0, 0]).itens).toHaveLength(1)
  })

  it('preserva valorTotal e estabelecimento', () => {
    const out = filterItens(data2itens, [0])
    expect(out.valorTotal).toBe(data2itens.valorTotal)
    expect(out.estabelecimento).toEqual(data2itens.estabelecimento)
  })

  it('sem exclusões, devolve todos os itens', () => {
    expect(filterItens(data2itens, []).itens).toHaveLength(2)
  })
})
