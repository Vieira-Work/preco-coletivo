import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
vi.mock('../nfce/repository.js', () => ({ notaExists: vi.fn(), saveNota: vi.fn() }))
import { handlePostNota } from './notas.post'
import { notaExists, saveNota } from '../nfce/repository'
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
    vi.mocked(saveNota).mockResolvedValue(true)
    expect(await handlePostNota({ qrUrl: url, html }, client)).toEqual({ status: 'criada' })
    expect(saveNota).toHaveBeenCalledWith(client, expect.objectContaining({ chaveAcesso: chave, estabelecimento: expect.objectContaining({ uf: 'RJ' }) }))
  })
  it('rejects a returned note with a different key', async () => {
    expect((await handlePostNota({ qrUrl: url, html: spHtml }, client)).motivo).toMatch(/não corresponde/)
    expect(saveNota).not.toHaveBeenCalled()
  })
  it('ingests a note from any state (PE) via the national pattern and persists its state', async () => {
    const peChave = '26' + chave.slice(2)
    const peUrl = `https://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${peChave}|2|1|2|hash`
    const html = spHtml.replace(/3526 1003 8437 8500 0233 6520 2000 0916 5410 0171 8311|35261003843785000233652020000916541001718311/g, peChave)
      .replace(/\bSP\b/g, 'PE')
    vi.mocked(saveNota).mockResolvedValue(true)
    expect(await handlePostNota({ qrUrl: peUrl, html }, client)).toEqual({ status: 'criada' })
    expect(saveNota).toHaveBeenCalledWith(client, expect.objectContaining({ chaveAcesso: peChave, estabelecimento: expect.objectContaining({ uf: 'PE' }) }))
  })
  it('ingests the real PE note (canonical NF-e XML, not HTML)', async () => {
    const peChave = '26261151632927000185650020002497901002497919'
    const peUrl = `http://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${peChave}|2|1|1|4281DF6F54F9EE07A6DBA41F488E532691336AAC`
    const xml = readFileSync(new URL(`../../spike/fixtures/${peChave}.xml`, import.meta.url), 'utf8')
    vi.mocked(saveNota).mockResolvedValue(true)
    expect(await handlePostNota({ qrUrl: peUrl, html: xml }, client)).toEqual({ status: 'criada' })
    expect(saveNota).toHaveBeenCalledWith(client, expect.objectContaining({
      chaveAcesso: peChave,
      estabelecimento: expect.objectContaining({ uf: 'PE', cnpj: '51632927000185' }),
    }))
  })
})
