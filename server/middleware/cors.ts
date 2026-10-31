/**
 * CORS para o app empacotado no Capacitor.
 *
 * O webview roda em `capacitor://localhost` (iOS) / `http://localhost` (Android)
 * e faz `fetch` cross-origin para a API (dev: http://localhost:3000; produção: a
 * API hospedada). Sem estes cabeçalhos o browser bloqueia o POST — e o preflight
 * OPTIONS, que não tem handler próprio, cairia no 404 da SPA.
 *
 * Não usamos credenciais (cookies), então `origin: '*'` é seguro.
 */
import {
  defineEventHandler,
  appendCorsHeaders,
  appendCorsPreflightHeaders,
  sendNoContent,
} from 'h3'

const corsOptions = {
  origin: '*',
  methods: '*',
  allowHeaders: '*',
} as const

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return

  if (event.method === 'OPTIONS') {
    appendCorsPreflightHeaders(event, corsOptions)
    return sendNoContent(event, 204)
  }

  appendCorsHeaders(event, corsOptions)
})
