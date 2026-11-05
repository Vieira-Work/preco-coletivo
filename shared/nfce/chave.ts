/**
 * Extracts the `p` query-string parameter from a Brazilian NFC-e consult URL.
 *
 * Aceita o padrão nacional de qualquer estado: uma URL http(s) num domínio
 * oficial `.gov.br` que carregue o parâmetro `p`. A UF não é mais amarrada ao
 * host — ela é derivada da chave de acesso (ver `ufSiglaFromChave`). O sufixo
 * `.gov.br` é só um guard-rail para a WebView não abrir um host arbitrário de
 * um QR malicioso. Devolve null para URL inválida, host fora de `.gov.br`,
 * protocolo/credenciais inseguros, ou ausência de `p`.
 */
export function extractQrParam(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }

  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.port) {
    return null
  }

  if (!parsed.hostname.endsWith('.gov.br')) {
    return null
  }

  return parsed.searchParams.get('p')
}

/**
 * Splits the `p` query param on `|` and returns field 0, the 44-digit access key.
 * Throws Error if field 0 is not exactly 44 digits.
 */
export function parseChaveFromQrParam(p: string): string {
  const chave = p.split('|')[0]
  if (!/^\d{44}$/.test(chave)) {
    throw new Error(
      `chave_acesso inválida: esperado 44 dígitos, encontrado "${chave}" (${chave.length} chars)`,
    )
  }
  return chave
}

/**
 * Returns the UF code (first 2 characters) of the access key.
 */
export function ufFromChave(chave: string): string {
  return chave.slice(0, 2)
}

// Código IBGE da UF → sigla. Lista canônica: shared/buscar/estados.ts; mantida
// aqui para que `chave.ts` continue sem dependências (usado no servidor, no
// cliente e no spike). Os códigos do IBGE são fixos e não mudam.
const UF_SIGLA_POR_CODIGO: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP',
  '17': 'TO', '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB',
  '26': 'PE', '27': 'AL', '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES',
  '33': 'RJ', '35': 'SP', '41': 'PR', '42': 'SC', '43': 'RS', '50': 'MS',
  '51': 'MT', '52': 'GO', '53': 'DF',
}

/**
 * Sigla da UF (ex. 'PE') a partir dos 2 primeiros dígitos da chave.
 * Devolve o próprio código se a UF for desconhecida.
 */
export function ufSiglaFromChave(chave: string): string {
  const codigo = ufFromChave(chave)
  return UF_SIGLA_POR_CODIGO[codigo] ?? codigo
}

/**
 * Returns true if the access key belongs to São Paulo (UF code 35).
 */
export function isSaoPaulo(chave: string): boolean {
  return ufFromChave(chave) === '35'
}
