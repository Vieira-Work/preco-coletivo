import { RjIngest } from '../capacitor/rj-ingest'
import { parseNfcePage, type NfceData } from '../../shared/nfce/parse'
import { extractQrParam, parseChaveFromQrParam, ufFromChave } from '../../shared/nfce/chave'

/**
 * Resultado da ingestão no cliente. Para RJ já trazemos o HTML (buscado pela
 * WebView) e os dados parseados (para a tela de revisão). Para SP, só o qrUrl —
 * o servidor é quem busca.
 */
export type IngestResult =
  | { uf: 'RJ'; qrUrl: string; html: string; data: NfceData }
  | { uf: 'SP'; qrUrl: string }

/**
 * Roteia a ingestão por estado: RJ busca a nota via WebView (plugin) e parseia
 * para exibir; SP segue server-side. Erros do plugin (`SEFAZ_BLOCKED`/`TIMEOUT`)
 * e de parse são propagados para a página tratar.
 */
export function useNotaIngest() {
  async function ingest(qrUrl: string): Promise<IngestResult> {
    const p = extractQrParam(qrUrl)
    if (!p) {
      throw new Error('URL não reconhecida como QR code NFC-e de São Paulo ou do Rio de Janeiro.')
    }
    const chave = parseChaveFromQrParam(p)
    const uf = ufFromChave(chave) === '33' ? 'RJ' : 'SP'

    if (uf === 'SP') return { uf: 'SP', qrUrl }

    const { html } = await RjIngest.fetchNota({ qrUrl })
    const data = parseNfcePage(html) // lança se o HTML não for uma nota válida
    return { uf: 'RJ', qrUrl, html, data }
  }

  return { ingest }
}
