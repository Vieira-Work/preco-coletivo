import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { searchPrecos } from './search'

describe('price search state coverage', () => {
  it('returns each store UF alongside its municipality and history', async () => {
    const select = vi.fn().mockReturnThis()
    const client = {
      from: vi.fn().mockReturnThis(), select,
      ilike: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ error: null, data: ['SP', 'RJ'].map(uf => ({
        descricao: 'Leite', valor_unitario: 5, data: '2026-10-31', estabelecimento_id: uf,
        estabelecimento: { razao_social: 'Mercado', municipio: 'Bom Jesus', uf },
      })) }),
    }
    const results = await searchPrecos(client as unknown as SupabaseClient, 'leite')
    expect(select.mock.calls[0]![0]).toMatch(/municipio,\s+uf/)
    expect(results.map(item => item.uf)).toEqual(['SP', 'RJ'])
    expect(results.every(item => item.historico.length === 1)).toBe(true)
  })
})
