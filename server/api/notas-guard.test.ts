/**
 * Teste unitário do guard de tamanho em handlePostNota.
 * Não precisa de Supabase: o guard retorna antes de qualquer uso do client.
 */
import { describe, it, expect } from 'vitest'
import { handlePostNota, MAX_HTML_LENGTH } from './notas.post.js'
import type { SupabaseClient } from '@supabase/supabase-js'

// O client nunca é tocado neste caminho; um stub que explode garante isso.
const explodingClient = new Proxy({}, {
  get() { throw new Error('client não deveria ser usado quando o guard rejeita') },
}) as unknown as SupabaseClient

describe('POST /api/notas — guard de tamanho', () => {
  it('rejeita HTML acima do teto sem tocar no banco', async () => {
    const html = 'x'.repeat(MAX_HTML_LENGTH + 1)
    const res = await handlePostNota({ qrUrl: 'https://exemplo', html }, explodingClient)
    expect(res).toEqual({ status: 'rejeitada', motivo: 'Conteúdo da nota grande demais.' })
  })

  it('não barra por tamanho quando o HTML está dentro do teto (segue para validação da URL)', async () => {
    const html = 'x'.repeat(1000)
    const res = await handlePostNota({ qrUrl: 'url-invalida', html }, explodingClient)
    // Passou do guard e caiu na validação de URL (sem tocar no banco).
    expect(res.status).toBe('rejeitada')
    expect(res.motivo).not.toBe('Conteúdo da nota grande demais.')
  })
})
