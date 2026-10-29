import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
vi.mock('../nfce/repository.js', () => ({ notaExists: vi.fn(), saveNota: vi.fn(), fetchNfceHtml: vi.fn() }))
import { handlePostNota } from './notas.post'
import { fetchNfceHtml, notaExists, saveNota } from '../nfce/repository'
const chave = '33261010988303000380650030003311521446992329'
const url = `https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=${chave}|2|1|2|hash`
const client = {} as SupabaseClient
const spHtml = readFileSync(new URL('../../spike/fixtures/35261003843785000233652020000916541001718311.html', import.meta.url), 'utf8')
afterEach(() => vi.resetAllMocks())
describe('RJ ingestion route', () => {
  it('reuses the common layout parser for RJ and persists its state', async () => {
    // Synthetic common-layout HTML: this does not represent a captured RJ page.
    const html = spHtml.replace(/3526 1003 8437 8500 0233 6520 2000 0916 5410 0171 8311|35261003843785000233652020000916541001718311/g, chave)
      .replace(/\bSP\b/g, 'RJ')
    vi.mocked(fetchNfceHtml).mockResolvedValue(html)
    vi.mocked(saveNota).mockResolvedValue(true)
    expect(await handlePostNota({ qrUrl: url }, client)).toEqual({ status: 'criada' })
    expect(saveNota).toHaveBeenCalledWith(client, expect.objectContaining({ chaveAcesso: chave, estabelecimento: expect.objectContaining({ uf: 'RJ' }) }))
  })
  it('reports IP blocking without attempting to persist', async () => {
    vi.mocked(fetchNfceHtml).mockRejectedValue(new Error('SEFAZ_IP_BLOCKED'))
    expect((await handlePostNota({ qrUrl: url }, client)).motivo).toMatch(/bloqueou.*IP/)
    expect(saveNota).not.toHaveBeenCalled()
  })
  it('rejects a returned note with a different key', async () => {
    vi.mocked(fetchNfceHtml).mockResolvedValue(spHtml)
    expect((await handlePostNota({ qrUrl: url }, client)).motivo).toMatch(/não corresponde/)
    expect(saveNota).not.toHaveBeenCalled()
  })
  it('rejects a state mismatched with the portal before database or network calls', async () => {
    expect((await handlePostNota({ qrUrl: url.replace(chave, '35' + chave.slice(2)) }, client)).status).toBe('rejeitada')
    expect(notaExists).not.toHaveBeenCalled()
    expect(fetchNfceHtml).not.toHaveBeenCalled()
  })
})
