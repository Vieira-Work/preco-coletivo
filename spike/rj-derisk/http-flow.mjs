/**
 * SPIKE (descartável) — caminho "HTTP puro" do RJ.
 *
 * Equivale ao curl / ao HTTP nativo que o Capacitor faria: GET -> extrai
 * ViewState -> POST do form JSF -> segue o 302 -> HTML da nota. SEM navegador,
 * SEM fingerprint, SEM executar o JS do F5 Shape.
 *
 * Objetivo: medir, DO SEU IP, se esse caminho passa e por quantas tentativas
 * antes de o F5 Shape reclamar. Rode na SUA máquina (IP residencial ~ celular).
 *
 *   node spike/rj-derisk/http-flow.mjs '<URL original do QR do RJ>' [N] [delayMs]
 *
 * Não escreve no banco, não guarda HTML. Puro diagnóstico.
 */
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const url = process.argv[2]
const N = Number(process.argv[3] || 5)
const delayMs = Number(process.argv[4] || 3000)
if (!url || new URL(url).hostname !== 'consultadfe.fazenda.rj.gov.br') {
  throw new Error('Passe a URL ORIGINAL do QR do RJ como primeiro argumento')
}
const origin = new URL(url).origin
const qrParam = new URL(url).searchParams.get('p')

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** Faz uma requisição seguindo redirects manualmente, carregando cookies. */
async function req(target, { method = 'GET', body, cookies, referer } = {}) {
  let current = target
  for (let hop = 0; hop <= 5; hop++) {
    const res = await fetch(current, {
      method: hop === 0 ? method : 'GET',
      redirect: 'manual',
      body: hop === 0 ? body : undefined,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        ...(referer ? { Referer: referer } : {}),
        ...(hop === 0 && body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(cookies.size ? { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      },
    })
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(';')[0]
      const i = pair.indexOf('=')
      if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1))
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location')
      const next = new URL(loc, current)
      if (next.origin !== origin) throw new Error(`redirect fora de origem: ${next.origin}`)
      await res.body?.cancel()
      current = next.href
      continue
    }
    const html = await res.text()
    return { status: res.status, html, finalUrl: current }
  }
  throw new Error('redirects demais')
}

function classify(html) {
  if (/bloqueia acessos provenientes|mensagem de bloqueio/i.test(html)) return 'BLOQUEIO'
  if (/Chave de [Aa]cesso/.test(html) && /CNPJ/.test(html)) return 'NOTA_OK'
  if (/btSubmitQRCode/.test(html)) return 'FORM_JSF (nota não carregou)'
  return 'DESCONHECIDO'
}

async function oneAttempt() {
  const cookies = new Map()
  const step1 = await req(url, { cookies })
  const s1 = classify(step1.html)
  if (s1 === 'BLOQUEIO') return { result: 'BLOQUEIO', where: 'GET' }
  const vs = step1.html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]*)"/)?.[1]
  const action = step1.html.match(/action="([^"]*)"/i)?.[1]
  if (!vs || !action) return { result: 'SEM_VIEWSTATE', where: 'GET', s1 }

  const form = new URLSearchParams()
  form.set('formulario', 'formulario')
  form.set('btSubmitQRCode', 'btSubmitQRCode')
  for (const k of ['chNFe', 'nVersao', 'cDest', 'tpAmb', 'dhEmi', 'vNF', 'vICMS', 'digVal', 'cIdToken', 'cHashQRCode']) form.set(k, '')
  form.set('p', qrParam)
  form.set('recaptchaResponse', '')
  form.set('javax.faces.ViewState', vs)

  const step2 = await req(origin + action, { method: 'POST', body: form.toString(), cookies, referer: url })
  return { result: classify(step2.html), where: 'POST', finalUrl: step2.finalUrl }
}

console.log(`IP de saída deste terminal:`, await (await fetch('https://api.ipify.org')).text())
console.log(`Rodando HTTP puro ${N}x (delay ${delayMs}ms)\n`)
let ok = 0, firstBlock = null
for (let i = 1; i <= N; i++) {
  const t = Date.now()
  try {
    const r = await oneAttempt()
    const ms = Date.now() - t
    if (r.result === 'NOTA_OK') ok++
    if (r.result === 'BLOQUEIO' && firstBlock === null) firstBlock = i
    console.log(`#${i} ${r.result} (${ms}ms)${r.where ? ' @' + r.where : ''}`)
  } catch (e) {
    console.log(`#${i} ERRO: ${e.message}`)
  }
  if (i < N) await sleep(delayMs)
}
console.log(`\nResumo: ${ok}/${N} recuperaram a nota.` + (firstBlock ? ` Primeiro bloqueio na tentativa #${firstBlock}.` : ' Nenhum bloqueio.'))
