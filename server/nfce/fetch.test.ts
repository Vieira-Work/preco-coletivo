import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchNfceHtml } from './repository'

afterEach(() => vi.unstubAllGlobals())
const url = 'https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=test'
describe('Sefaz consultation', () => {
  it('preserves the session cookie when redirecting to cid=1', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/consultaNFCe/paginas/resultadoQRCode2.faces?cid=1', 'set-cookie': 'JSESSIONID=abc; Path=/consultaNFCe; HttpOnly' } }))
      .mockResolvedValueOnce(new Response('<html>nota</html>'))
    vi.stubGlobal('fetch', fetch)
    expect(await fetchNfceHtml(url)).toBe('<html>nota</html>')
    expect(fetch.mock.calls[1][0]).toContain('cid=1')
    expect(fetch.mock.calls[1][1].headers.Cookie).toBe('JSESSIONID=abc')
  })
  it('sends a browser User-Agent so Sefaz does not serve the bot-block page', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('<html>nota</html>'))
    vi.stubGlobal('fetch', fetch)
    await fetchNfceHtml(url)
    const headers = fetch.mock.calls[0][1].headers
    expect(headers['User-Agent']).toMatch(/Mozilla\/5\.0.*Chrome\//)
  })
  it('detects IP blocking even with HTTP 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nosso serviço bloqueia acessos provenientes desses endereços IP')))
    await expect(fetchNfceHtml(url)).rejects.toThrow('SEFAZ_IP_BLOCKED')
  })
  it('does not follow redirects to other origins', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } }))
    vi.stubGlobal('fetch', fetch)
    await expect(fetchNfceHtml(url)).rejects.toThrow('não permitido')
    expect(fetch).toHaveBeenCalledOnce()
  })
})
