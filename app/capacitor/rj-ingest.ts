import { registerPlugin } from '@capacitor/core'

/**
 * Ponte para o plugin nativo RjIngest (iOS/Swift).
 *
 * Abre um WKWebView escondido no aparelho e devolve o `outerHTML` da nota, para
 * qualquer estado (SP e RJ). No RJ o WKWebView ainda passa pelo F5 Shape da
 * SEFAZ (mecanismo validado no spike do gate); o nome `RjIngest` é histórico.
 */
export interface RjIngestPlugin {
  /**
   * Resolve com o HTML da nota quando ela carrega.
   * Rejeita com `code: 'SEFAZ_BLOCKED'` se a SEFAZ devolve a página de bloqueio,
   * ou `code: 'TIMEOUT'` se exceder `timeoutMs` (default 30000).
   */
  fetchNota(options: { qrUrl: string; timeoutMs?: number }): Promise<{ html: string }>
}

// O nome 'RjIngest' precisa casar com o `jsName` do plugin Swift.
export const RjIngest = registerPlugin<RjIngestPlugin>('RjIngest')
