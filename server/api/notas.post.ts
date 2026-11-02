/**
 * POST /api/notas
 *
 * Body: { qrUrl: string; html: string; itensExcluidos?: number[] }
 * Response: { status: 'criada' | 'ja_existe' | 'rejeitada'; motivo?: string }
 *
 * O cliente (WebView do app) sempre envia o `html` da nota; o servidor não
 * consulta a Sefaz. Checks (cheapest-first):
 *   1. extractQrParam     — validates URL format / SP/RJ hostname / path
 *   2. parseChaveFromQrParam — extracts and validates the 44-digit chave
 *   3. matchesQrState         — rejects mismatched states BEFORE any DB call
 *   4. notaExists         — short-circuits to 'ja_existe' (1 DB read, no write)
 *   5. html obrigatório   — rejeita se ausente; re-parseia o HTML do cliente
 *   6. parseNfcePage      — parses HTML
 *   7. saveNota           — writes to DB
 *
 * The service-role Supabase client is constructed server-side from runtime env.
 * It is never sent to the browser.
 */

import { defineEventHandler, readBody, createError } from 'h3'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { extractQrParam, parseChaveFromQrParam, matchesQrState } from '../../shared/nfce/chave.js'
import { parseNfcePage } from '../../shared/nfce/parse.js'
import { notaExists, saveNota } from '../nfce/repository.js'
import { filterItens } from '../nfce/selecao.js'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PostNotaResponse {
  status: 'criada' | 'ja_existe' | 'rejeitada'
  motivo?: string
}

// Notas reais ficam bem abaixo disso; o teto limita abuso/DoS por HTML gigante
// numa função serverless.
export const MAX_HTML_LENGTH = 2_000_000

// ── Core logic (exported for unit-testing without h3 context) ─────────────────

/**
 * Processes a scanned QR URL and persists the NFC-e if valid and new.
 * Accepts an injected Supabase client so tests can supply a real local client
 * without needing the Nuxt runtime.
 */
export async function handlePostNota(
  body: { qrUrl: unknown; html?: unknown; itensExcluidos?: unknown },
  client: SupabaseClient,
): Promise<PostNotaResponse> {
  const { qrUrl } = body

  // ── 0. Guard de tamanho ───────────────────────────────────────────────────
  // Checado antes de qualquer parse ou chamada ao banco.
  if (typeof body.html === 'string' && body.html.length > MAX_HTML_LENGTH) {
    return { status: 'rejeitada', motivo: 'Conteúdo da nota grande demais.' }
  }

  // ── 1. Validate URL shape & extract the p param ───────────────────────────
  if (typeof qrUrl !== 'string' || !qrUrl) {
    return { status: 'rejeitada', motivo: 'URL inválida ou ausente.' }
  }

  const p = extractQrParam(qrUrl)
  if (!p) {
    return {
      status: 'rejeitada',
      motivo: 'URL não reconhecida como QR code NFC-e de São Paulo ou do Rio de Janeiro.',
    }
  }

  // ── 2. Extract the 44-digit chave ─────────────────────────────────────────
  let chave: string
  try {
    chave = parseChaveFromQrParam(p)
  } catch {
    return {
      status: 'rejeitada',
      motivo: 'Chave de acesso inválida no QR code.',
    }
  }

  // ── 3. Reject mismatched states (cheapest network guard) ───────────────────────
  if (!matchesQrState(qrUrl, chave)) {
    return {
      status: 'rejeitada',
      motivo:
        'A chave da nota não corresponde ao estado do portal de São Paulo ou do Rio de Janeiro.',
    }
  }

  // ── 4. Short-circuit if already in DB (1 read, no write, no network) ──────
  if (await notaExists(client, chave)) {
    return { status: 'ja_existe' }
  }

  // ── 5. Obtain the Sefaz page HTML ─────────────────────────────────────────
  // O cliente (WebView do app) sempre pré-busca a página e envia o HTML. O
  // servidor nunca consulta a Sefaz — ele só re-parseia o HTML recebido.
  const html = typeof body.html === 'string' && body.html.trim() ? body.html : null
  if (!html) {
    return { status: 'rejeitada', motivo: 'HTML da nota ausente. Reenvie pelo app.' }
  }
  if (/bloqueia acessos provenientes|mensagem de bloqueio/i.test(html)) {
    return {
      status: 'rejeitada',
      motivo: 'A consulta no app foi bloqueada pela Sefaz. Tente novamente.',
    }
  }

  // ── 6. Parse the HTML ─────────────────────────────────────────────────────
  let data
  try {
    data = parseNfcePage(html)
  } catch {
    return {
      status: 'rejeitada',
      motivo: 'Não foi possível interpretar a nota fiscal retornada pela Sefaz.',
    }
  }

  if (data.chaveAcesso !== chave || data.estabelecimento.uf !== (chave.startsWith('33') ? 'RJ' : 'SP')) {
    return { status: 'rejeitada', motivo: 'A nota retornada pela Sefaz não corresponde ao QR code enviado.' }
  }

  // ── 7. Drop items the user chose not to share (Fluxo C) ───────────────────
  if (Array.isArray(body.itensExcluidos)) {
    data = filterItens(data, body.itensExcluidos)
    if (data.itens.length === 0) {
      return { status: 'rejeitada', motivo: 'Nenhum item selecionado para compartilhar.' }
    }
  }

  // ── 8. Persist ────────────────────────────────────────────────────────────
  const inserted = await saveNota(client, data)

  return { status: inserted ? 'criada' : 'ja_existe' }
}

// ── h3 event handler (Nuxt server route) ─────────────────────────────────────

export default defineEventHandler(async (event) => {
  const body = await readBody<{ qrUrl: unknown; html?: unknown; itensExcluidos?: unknown }>(event)

  // Build the service-role client from runtime env (server-side only).
  // In Nuxt the canonical way is serverSupabaseServiceRole(event) but that
  // requires #imports. Reading from process.env works both in Nuxt and in tests.
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_KEY

  if (!url || !key) {
    throw createError({
      statusCode: 500,
      message: 'Missing SUPABASE_URL or SUPABASE_SERVICE_KEY env vars.',
    })
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return handlePostNota(body, client)
})
