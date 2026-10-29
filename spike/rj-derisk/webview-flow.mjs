/**
 * SPIKE (descartável) — caminho "WebView / navegador real" do RJ.
 *
 * Equivale ao que o app Capacitor faria: abre a URL do QR num navegador real
 * (Chrome instalado), deixa o JS do F5 Shape (/TSPD/) rodar e o form auto-submeter,
 * e lê o HTML renderizado da nota. Contexto NOVO a cada tentativa, imitando uma
 * WebView por escaneada.
 *
 * Objetivo: medir, DO SEU IP, se o navegador real passa de forma estável e
 * reutilizável (vs. o HTTP puro). Rode na SUA máquina.
 *
 *   # instale o playwright só pra este spike (usa o Chrome já instalado):
 *   npm i -D playwright
 *   node spike/rj-derisk/webview-flow.mjs '<URL original do QR do RJ>' [N] [delayMs]
 *   # depois, se quiser: npm rm playwright
 *
 * headless:false abre janelas visíveis de propósito — é o modo que passa.
 * Não escreve no banco nem guarda HTML.
 */
const url = process.argv[2]
const N = Number(process.argv[3] || 5)
const delayMs = Number(process.argv[4] || 3000)
if (!url || new URL(url).hostname !== 'consultadfe.fazenda.rj.gov.br') {
  throw new Error('Passe a URL ORIGINAL do QR do RJ como primeiro argumento')
}
const origin = new URL(url).origin
const sleep = ms => new Promise(r => setTimeout(r, ms))
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

function classify(text) {
  if (/bloqueia acessos provenientes|mensagem de bloqueio/i.test(text)) return 'BLOQUEIO'
  if (/Chave de [Aa]cesso/.test(text) && /CNPJ/.test(text)) return 'NOTA_OK'
  return 'DESCONHECIDO'
}

console.log(`Rodando WebView (Chrome real, visível) ${N}x (delay ${delayMs}ms)\n`)
let ok = 0, firstBlock = null
const browser = await chromium.launch({ channel: 'chrome', headless: false, timeout: 15000 })
try {
  for (let i = 1; i <= N; i++) {
    const t = Date.now()
    const context = await browser.newContext({ locale: 'pt-BR', serviceWorkers: 'block' })
    try {
      const page = await context.newPage()
      // Mantém a navegação só no portal oficial, inclusive após o auto-submit.
      await page.route('**/*', route => {
        const r = route.request()
        if (r.isNavigationRequest() && new URL(r.url()).origin !== origin) return route.abort()
        return route.continue()
      })
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 })
      const text = await page.locator('body').innerText()
      const result = classify(text)
      if (result === 'NOTA_OK') ok++
      if (result === 'BLOQUEIO' && firstBlock === null) firstBlock = i
      console.log(`#${i} ${result} (${Date.now() - t}ms) url=${new URL(page.url()).pathname}`)
    } catch (e) {
      console.log(`#${i} ERRO: ${e.message}`)
    } finally {
      await context.close()
    }
    if (i < N) await sleep(delayMs)
  }
} finally {
  await browser.close()
}
console.log(`\nResumo: ${ok}/${N} recuperaram a nota.` + (firstBlock ? ` Primeiro bloqueio na #${firstBlock}.` : ' Nenhum bloqueio.'))
