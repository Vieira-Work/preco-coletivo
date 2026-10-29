import { describe, it, expect } from 'vitest'
import { extractQrParam, parseChaveFromQrParam, ufFromChave, isSaoPaulo } from './chave'

const REAL_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261003843785000233652020000916541001718311|2|1|1|2fb2370b95c094080d4f136e75ac15265de65231'

const REAL_P =
  '35261003843785000233652020000916541001718311|2|1|1|2fb2370b95c094080d4f136e75ac15265de65231'

const CHAVE = '35261003843785000233652020000916541001718311'

describe('extractQrParam', () => {
  it('returns the p value for a real SP consult URL', () => {
    expect(extractQrParam(REAL_URL)).toBe(REAL_P)
  })

  it('returns null when host is not nfce.fazenda.sp.gov.br', () => {
    expect(extractQrParam('https://www.example.com/page?p=' + REAL_P)).toBeNull()
  })

  it('returns null when the p param is absent', () => {
    expect(
      extractQrParam(
        'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx',
      ),
    ).toBeNull()
  })

  it('returns null when host matches but path is wrong', () => {
    expect(
      extractQrParam('https://nfce.fazenda.sp.gov.br/totally-other-path?p=' + REAL_P),
    ).toBeNull()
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
