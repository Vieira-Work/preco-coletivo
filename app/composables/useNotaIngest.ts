import { RjIngest } from '../capacitor/rj-ingest'
import { parseNfcePage, type NfceData } from '#shared/nfce/parse'
import { extractQrParam, parseChaveFromQrParam, ufSiglaFromChave } from '#shared/nfce/chave'

/**
 * Resultado da ingestão no cliente. Para todo estado a WebView busca o HTML e o
 * cliente o parseia (só para montar a tela de revisão — o servidor re-parseia e
 * é a fonte da verdade). A `uf` (sigla) é derivada da chave, só para exibição.
 */
export type IngestResult = { uf: string; qrUrl: string; html: string; data: NfceData }

/**
 * Busca a nota via WebView (plugin) e parseia para exibir, para qualquer estado.
 * Erros do plugin (`SEFAZ_BLOCKED`/`TIMEOUT`) e de parse são propagados para a
 * página tratar.
 */
export function useNotaIngest() {
  async function ingest(qrUrl: string): Promise<IngestResult> {
    const p = extractQrParam(qrUrl)
    if (!p) {
      throw new Error('URL não reconhecida como QR code de NFC-e.')
    }
    const chave = parseChaveFromQrParam(p)
    const uf = ufSiglaFromChave(chave)

    const { html } = await RjIngest.fetchNota({ qrUrl })
    const data = parseNfcePage(html) // lança se o HTML não for uma nota válida
    return { uf, qrUrl, html, data }
  }

  return { ingest }
}
