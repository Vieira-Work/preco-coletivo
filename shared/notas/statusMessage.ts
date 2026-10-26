/**
 * Maps the POST /api/notas response status to a user-facing message.
 * Pure function — no I/O, fully unit-testable.
 */

export interface NotaApiResponse {
  status: 'criada' | 'ja_existe' | 'rejeitada'
  motivo?: string
}

export function statusToMessage(res: NotaApiResponse): string {
  switch (res.status) {
    case 'criada':
      return 'Nota registrada, obrigado por contribuir!'
    case 'ja_existe':
      return 'Essa nota já está no banco.'
    case 'rejeitada':
      return res.motivo ?? 'Nota rejeitada.'
    default: {
      // TypeScript exhaustiveness guard
      const _exhaustive: never = res.status
      return 'Resposta inesperada do servidor.'
    }
  }
}
