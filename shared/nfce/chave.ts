const SP_HOSTS = new Set(['nfce.fazenda.sp.gov.br', 'www.nfce.fazenda.sp.gov.br'])

/**
 * Extracts the `p` query-string parameter from an NFC-e SP consult URL.
 * Returns null if the URL is invalid, from a foreign host, has a wrong path,
 * or lacks the `p` param.
 */
export function extractQrParam(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }

  if (!SP_HOSTS.has(parsed.hostname)) {
    return null
  }

  if (!parsed.pathname.includes('NFCeConsultaPublica')) {
    return null
  }

  const p = parsed.searchParams.get('p')
  if (!p) {
    return null
  }

  return p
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

/**
 * Returns true if the access key belongs to São Paulo (UF code 35).
 */
export function isSaoPaulo(chave: string): boolean {
  return ufFromChave(chave) === '35'
}
