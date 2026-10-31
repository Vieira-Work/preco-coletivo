import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('../capacitor/rj-ingest', () => ({ RjIngest: { fetchNota: vi.fn() } }))
import { RjIngest } from '../capacitor/rj-ingest'
import { useNotaIngest } from './useNotaIngest'

const rjChave = '33261010988303000380650030003311521446992329'
const rjQrUrl = `https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=${rjChave}|2|1|2|h`
const spQrUrl =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261003843785000233652020000916541001718311|2|1|1|hash'
const spHtml = readFileSync(
  join(import.meta.dirname, '../../spike/fixtures/35261003843785000233652020000916541001718311.html'),
  'utf8',
)
const rjHtml = spHtml
  .replace(/3526 1003 8437 8500 0233 6520 2000 0916 5410 0171 8311|35261003843785000233652020000916541001718311/g, rjChave)
  .replace(/\bSP\b/g, 'RJ')

beforeEach(() => vi.resetAllMocks())

describe('useNotaIngest', () => {
  const { ingest } = useNotaIngest()

  it('RJ: busca via plugin e devolve data parseada', async () => {
    vi.mocked(RjIngest.fetchNota).mockResolvedValue({ html: rjHtml })
    const r = await ingest(rjQrUrl)
    expect(r).toMatchObject({
      uf: 'RJ',
      qrUrl: rjQrUrl,
      html: rjHtml,
      data: { estabelecimento: { uf: 'RJ' }, chaveAcesso: rjChave },
    })
    expect(RjIngest.fetchNota).toHaveBeenCalledWith({ qrUrl: rjQrUrl })
  })

  it('SP: busca via plugin e devolve data parseada', async () => {
    vi.mocked(RjIngest.fetchNota).mockResolvedValue({ html: spHtml })
    const r = await ingest(spQrUrl)
    expect(r).toMatchObject({
      uf: 'SP', qrUrl: spQrUrl, html: spHtml,
      data: { estabelecimento: { uf: 'SP' } },
    })
    expect(RjIngest.fetchNota).toHaveBeenCalledWith({ qrUrl: spQrUrl })
  })

  it('propaga erro quando parseNfcePage lança no html do plugin', async () => {
    vi.mocked(RjIngest.fetchNota).mockResolvedValue({ html: '<html>lixo</html>' })
    await expect(ingest(rjQrUrl)).rejects.toBeTruthy()
  })
})
