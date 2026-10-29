import type { NfceData } from '../../shared/nfce/parse.js'

/**
 * Returns a copy of `data` without the items at the given indices.
 *
 * Invalid entries (out of range, negative, non-integer, non-number, repeated)
 * are ignored per-element, so a malformed list never silently disables the
 * exclusion — it still honors whichever indices are valid. Everything else —
 * valorTotal, estabelecimento, chaveAcesso, dataEmissao — is preserved
 * unchanged: valorTotal stays the note's printed total, not the sum of the
 * kept items.
 */
export function filterItens(data: NfceData, excluidos: readonly unknown[]): NfceData {
  const drop = new Set(
    excluidos.filter(
      (i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < data.itens.length,
    ),
  )
  return { ...data, itens: data.itens.filter((_, i) => !drop.has(i)) }
}
