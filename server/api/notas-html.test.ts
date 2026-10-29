import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
vi.mock('../nfce/repository.js', () => ({ notaExists: vi.fn(), saveNota: vi.fn(), fetchNfceHtml: vi.fn() }))
import { handlePostNota } from './notas.post'
import { fetchNfceHtml, notaExists, saveNota } from '../nfce/repository'

const chave = '33261010988303000380650030003311521446992329'
const qrUrl = `https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=${chave}|2|1|2|hash`
const client = {} as SupabaseClient
const spHtml = readFileSync(new URL('../../spike/fixtures/35261003843785000233652020000916541001718311.html', import.meta.url), 'utf8')
// Synthetic common-layout HTML repurposed as an RJ note for `chave`.
const rjHtml = spHtml
  .replace(/3526 1003 8437 8500 0233 6520 2000 0916 5410 0171 8311|35261003843785000233652020000916541001718311/g, chave)
  .replace(/\bSP\b/g, 'RJ')

afterEach(() => vi.resetAllMocks())

describe('ingestão por html fornecido pelo cliente', () => {
  it('usa o html fornecido e não chama o fetch da Sefaz', async () => {
    vi.mocked(notaExists).mockResolvedValue(false)
    vi.mocked(saveNota).mockResolvedValue(true)
    expect(await handlePostNota({ qrUrl, html: rjHtml }, client)).toEqual({ status: 'criada' })
    expect(fetchNfceHtml).not.toHaveBeenCalled()
    expect(saveNota).toHaveBeenCalled()
  })

  it('cai no fetch do servidor quando html é ausente, vazio ou não-string', async () => {
    for (const html of [undefined, '', '   ', 123]) {
      vi.resetAllMocks()
      vi.mocked(notaExists).mockResolvedValue(false)
      vi.mocked(fetchNfceHtml).mockResolvedValue(rjHtml)
      vi.mocked(saveNota).mockResolvedValue(true)
      await handlePostNota({ qrUrl, html }, client)
      expect(fetchNfceHtml).toHaveBeenCalledOnce()
    }
  })

  it('rejeita html que é a página de bloqueio da Sefaz', async () => {
    vi.mocked(notaExists).mockResolvedValue(false)
    const res = await handlePostNota(
      { qrUrl, html: 'nosso serviço bloqueia acessos provenientes desses endereços IP' },
      client,
    )
    expect(res.status).toBe('rejeitada')
    expect(res.motivo).toMatch(/bloque/i)
    expect(saveNota).not.toHaveBeenCalled()
  })

  it('rejeita html de uma nota com chave diferente do QR', async () => {
    vi.mocked(notaExists).mockResolvedValue(false)
    // spHtml carrega a chave de SP, que não corresponde ao qrUrl de RJ.
    const res = await handlePostNota({ qrUrl, html: spHtml }, client)
    expect(res.status).toBe('rejeitada')
    expect(saveNota).not.toHaveBeenCalled()
  })

  it('salva só os itens não excluídos', async () => {
    // O fixture tem 5 itens; excluindo o índice 0, sobram 4.
    vi.mocked(notaExists).mockResolvedValue(false)
    vi.mocked(saveNota).mockResolvedValue(true)
    await handlePostNota({ qrUrl, html: rjHtml, itensExcluidos: [0] }, client)
    expect(saveNota).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ itens: expect.objectContaining({ length: 4 }) }),
    )
  })

  it('honra os índices válidos mesmo se a lista tiver elementos não-numéricos', async () => {
    // Fail-safe: uma lista malformada não pode anular a exclusão (privacidade).
    vi.mocked(notaExists).mockResolvedValue(false)
    vi.mocked(saveNota).mockResolvedValue(true)
    await handlePostNota({ qrUrl, html: rjHtml, itensExcluidos: [0, 'x'] }, client)
    expect(saveNota).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ itens: expect.objectContaining({ length: 4 }) }),
    )
  })

  it('rejeita quando todos os itens são excluídos', async () => {
    vi.mocked(notaExists).mockResolvedValue(false)
    const res = await handlePostNota({ qrUrl, html: rjHtml, itensExcluidos: [0, 1, 2, 3, 4] }, client)
    expect(res.status).toBe('rejeitada')
    expect(saveNota).not.toHaveBeenCalled()
  })
})
