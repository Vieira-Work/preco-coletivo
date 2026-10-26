/**
 * GET /api/precos?q=<termo>
 *
 * Returns price history for all products whose description contains `q`
 * (case-insensitive substring match), grouped by (descricao, estabelecimento).
 *
 * Response: PrecoResultado[]
 *   - Empty or absent `q` → []
 *
 * The service-role Supabase client is constructed server-side from runtime env.
 * It is never sent to the browser.
 */

import { defineEventHandler, getQuery, createError } from 'h3'
import { createClient } from '@supabase/supabase-js'
import { searchPrecos } from '../nfce/search.js'
import type { PrecoResultado } from '../nfce/search.js'

export type { PrecoResultado }

export default defineEventHandler(async (event) => {
  const { q } = getQuery(event)

  // Empty / absent query → [] (no DB round-trip needed)
  if (!q || typeof q !== 'string' || q.trim().length === 0) {
    return [] as PrecoResultado[]
  }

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

  return searchPrecos(client, q)
})
