import type { NfceData } from './parse.js'

/**
 * Returns a copy of `data` without the items at the given indices.
 *
 * Invalid indices (out of range, negative, non-integer, repeated) are ignored.
 * Everything else — valorTotal, estabelecimento, chaveAcesso, dataEmissao — is
 * preserved unchanged: valorTotal stays the note's printed total, not the sum of
 * the kept items.
 */
export function filterItens(data: NfceData, excluidos: number[]): NfceData {
  const drop = new Set(
    excluidos.filter((i) => Number.isInteger(i) && i >= 0 && i < data.itens.length),
  )
  return { ...data, itens: data.itens.filter((_, i) => !drop.has(i)) }
}
