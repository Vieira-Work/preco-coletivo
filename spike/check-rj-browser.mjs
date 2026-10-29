/** Read-only smoke test. Does not persist the note or reuse personal profiles.
 * PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node spike/check-rj-browser.mjs '<QR URL>'
 * Requires Chrome installed. A visible window opens briefly for each consultation.
 */
import { performance } from 'node:perf_hooks'
import { parseNfcePage } from '../server/nfce/parse.ts'
import { extractQrParam, parseChaveFromQrParam, matchesQrState } from '../shared/nfce/chave.ts'

const url = process.argv[2]
if (!url || !extractQrParam(url) || new URL(url).hostname !== 'consultadfe.fazenda.rj.gov.br') {
  throw new Error('Provide an original RJ QR URL')
}
const chave = parseChaveFromQrParam(extractQrParam(url))
if (!matchesQrState(url, chave)) throw new Error('Portal and state do not match')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
for (const headless of [true, false]) {
  const started = performance.now()
  let browser
  let context
  const report = { mode: headless ? 'headless' : 'visible', ok: false }
  try {
    browser = await chromium.launch({ channel: 'chrome', headless, timeout: 15000 })
    context = await browser.newContext({ locale: 'pt-BR', serviceWorkers: 'block' })
    const page = await context.newPage()
    // Keep all navigations on the official portal, including redirects.
    await page.route('**/*', async route => {
      const request = route.request()
      if (request.isNavigationRequest() && new URL(request.url()).origin !== new URL(url).origin) {
        return route.abort()
      }
      return route.continue()
    })
    const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 })
    const html = await page.content()
    report.httpStatus = response?.status()
    report.blocked = /bloqueia acessos provenientes|mensagem de bloqueio/i.test(await page.locator('body').innerText())
    report.redirectedToResult = new URL(page.url()).pathname.endsWith('/resultadoQRCode2.faces')
    report.cookieCount = (await context.cookies()).length
    if (!report.blocked) {
      const data = parseNfcePage(html)
      if (data.chaveAcesso !== chave || data.estabelecimento.uf !== 'RJ') throw new Error('Returned note does not match QR')
      report.ok = true
      report.items = data.itens.length
      report.total = data.valorTotal
    }
  } catch (error) {
    report.error = error.message
  } finally {
    await context?.close()
    await browser?.close()
    report.browserClosed = !browser?.isConnected()
    report.elapsedMs = Math.round(performance.now() - started)
    console.log(JSON.stringify(report))
  }
}
