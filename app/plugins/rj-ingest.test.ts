import { describe, it, expect, vi } from 'vitest'

const registerPlugin = vi.fn((name: string) => ({ __plugin: name }))
vi.mock('@capacitor/core', () => ({ registerPlugin }))

describe('ponte RjIngest', () => {
  it('registra o plugin nativo com o nome "RjIngest"', async () => {
    const mod = await import('./rj-ingest')
    // O nome precisa casar com o jsName do plugin Swift (RjIngest), senão a
    // chamada JS não chega ao nativo.
    expect(registerPlugin).toHaveBeenCalledWith('RjIngest')
    expect(mod.RjIngest).toBeTruthy()
  })
})
