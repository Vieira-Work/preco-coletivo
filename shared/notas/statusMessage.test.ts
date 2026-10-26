import { describe, it, expect } from 'vitest'
import { statusToMessage } from './statusMessage.js'

describe('statusToMessage', () => {
  it('returns success message for criada', () => {
    expect(statusToMessage({ status: 'criada' })).toBe(
      'Nota registrada, obrigado por contribuir!',
    )
  })

  it('returns already-exists message for ja_existe', () => {
    expect(statusToMessage({ status: 'ja_existe' })).toBe(
      'Essa nota já está no banco.',
    )
  })

  it('returns motivo for rejeitada with motivo', () => {
    expect(
      statusToMessage({
        status: 'rejeitada',
        motivo: 'URL não reconhecida como QR code NFC-e de São Paulo.',
      }),
    ).toBe('URL não reconhecida como QR code NFC-e de São Paulo.')
  })

  it('falls back to generic message for rejeitada without motivo', () => {
    expect(statusToMessage({ status: 'rejeitada' })).toBe('Nota rejeitada.')
  })
})
