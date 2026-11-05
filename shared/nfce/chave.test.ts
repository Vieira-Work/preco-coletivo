import { describe, it, expect } from 'vitest'
import { extractQrParam, parseChaveFromQrParam, ufFromChave, ufSiglaFromChave, isSaoPaulo } from './chave'

const REAL_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261003843785000233652020000916541001718311|2|1|1|2fb2370b95c094080d4f136e75ac15265de65231'

const REAL_P =
  '35261003843785000233652020000916541001718311|2|1|1|2fb2370b95c094080d4f136e75ac15265de65231'

const CHAVE = '35261003843785000233652020000916541001718311'

// Pernambuco (código 26): mesma página padrão da SEFAZ, host próprio.
const PE_P = '26261003843785000233652020000916541001718311|2|1|1|abc'
const PE_URL = 'https://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=' + PE_P

describe('extractQrParam', () => {
  it('returns the p value for a real SP consult URL', () => {
    expect(extractQrParam(REAL_URL)).toBe(REAL_P)
  })

  it('accepts an NFC-e consult URL from any state on a .gov.br host (e.g. PE)', () => {
    expect(extractQrParam(PE_URL)).toBe(PE_P)
  })

  it('accepts a real captured PE QR URL (http + percent-encoded p)', () => {
    const real =
      'http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=26261151632927000185650020002497901002497919%7C2%7C1%7C1%7C4281DF6F54F9EE07A6DBA41F488E532691336AAC'
    const p = extractQrParam(real)
    expect(p).toBe('26261151632927000185650020002497901002497919|2|1|1|4281DF6F54F9EE07A6DBA41F488E532691336AAC')
    expect(ufSiglaFromChave(parseChaveFromQrParam(p!))).toBe('PE')
  })

  it('returns null when host is not a .gov.br domain', () => {
    expect(extractQrParam('https://www.example.com/page?p=' + REAL_P)).toBeNull()
  })

  it('returns null when the p param is absent', () => {
    expect(
      extractQrParam(
        'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx',
      ),
    ).toBeNull()
  })

  it('accepts any path on a .gov.br host (path is no longer state-specific)', () => {
    expect(
      extractQrParam('https://nfce.fazenda.sp.gov.br/totally-other-path?p=' + REAL_P),
    ).toBe(REAL_P)
  })

  it('handles a percent-encoded URL and decodes the p value', () => {
    const encoded = REAL_URL.replace(/\|/g, '%7C')
    expect(extractQrParam(encoded)).toBe(REAL_P)
  })

  it('returns null for an invalid (non-URL) string', () => {
    expect(extractQrParam('not a url')).toBeNull()
  })
})

describe('parseChaveFromQrParam', () => {
  it('returns the 44-digit key from "<chave>|2|1|1|<hash>"', () => {
    expect(parseChaveFromQrParam(REAL_P)).toBe(CHAVE)
  })

  it('throws when field 0 is not 44 digits', () => {
    expect(() => parseChaveFromQrParam('1234|2|1|1|hash')).toThrow(/44/)
  })
})

describe('ufFromChave', () => {
  it('returns the first 2 characters of the key', () => {
    expect(ufFromChave(CHAVE)).toBe('35')
  })
})

describe('ufSiglaFromChave', () => {
  it('maps the UF code to its sigla', () => {
    expect(ufSiglaFromChave(CHAVE)).toBe('SP')
    expect(ufSiglaFromChave('33' + CHAVE.slice(2))).toBe('RJ')
    expect(ufSiglaFromChave('26' + CHAVE.slice(2))).toBe('PE')
  })

  it('falls back to the raw code for an unknown UF', () => {
    expect(ufSiglaFromChave('99' + CHAVE.slice(2))).toBe('99')
  })
})

describe('isSaoPaulo', () => {
  it('returns true for a 35... key', () => {
    expect(isSaoPaulo(CHAVE)).toBe(true)
  })

  it('returns false for a 33... (RJ) key', () => {
    const rjChave = '33' + CHAVE.slice(2)
    expect(isSaoPaulo(rjChave)).toBe(false)
  })
})

describe('RJ QR code', () => {
  const p = '33261010988303000380650030003311521446992329|2|1|2|E33BE7F5E37C01C4028112FE6553453BD053941A'
  it('accepts the original RJ URL and decodes p', () => {
    expect(extractQrParam('https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=' + encodeURIComponent(p))).toBe(p)
  })
  it('rejects the session URL without the original key', () => {
    expect(extractQrParam('https://consultadfe.fazenda.rj.gov.br/consultaNFCe/paginas/resultadoQRCode2.faces?cid=1')).toBeNull()
  })
  it('rejects unsafe protocols, credentials and lookalike hosts', () => {
    for (const base of ['ftp://consultadfe.fazenda.rj.gov.br', 'https://user@consultadfe.fazenda.rj.gov.br', 'https://consultadfe.fazenda.rj.gov.br.evil.test']) {
      expect(extractQrParam(base + '/consultaNFCe/QRCode?p=' + p)).toBeNull()
    }
  })
})
