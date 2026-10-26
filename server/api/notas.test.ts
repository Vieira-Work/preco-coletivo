/**
 * Route tests for POST /api/notas.
 * fetchNfceHtml is stubbed — no real network calls.
 * notaExists and saveNota use the real local Supabase (port 54331).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// ── Fixture ───────────────────────────────────────────────────────────────────

const FIXTURE_PATH = join(
  import.meta.dirname,
  '../../spike/fixtures/35261003843785000233652020000916541001718311.html',
)
const fixtureHtml = readFileSync(FIXTURE_PATH, 'utf8')

// ── Stub fetchNfceHtml before importing the handler ───────────────────────────

vi.mock('../nfce/repository.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../nfce/repository.js')>()
  return {
    ...real,
    // fetchNfceHtml will be overridden per-test via vi.mocked
    fetchNfceHtml: vi.fn(async (_url: string) => fixtureHtml),
  }
})

// Import handler and repo AFTER mocking
const { handlePostNota } = await import('./notas.post.js')
const { fetchNfceHtml, notaExists } = await import('../nfce/repository.js')

// ── Local Supabase ────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331'
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_KEY ??
  'sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz'

function getClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function clearTables(client: SupabaseClient) {
  await client.from('observacao_preco').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('item_nota').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('nota').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('estabelecimento').delete().neq('id', '00000000-0000-0000-0000-000000000000')
}

// Valid SP QR URL using the fixture chave (35...)
const SP_QR_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica?p=35261003843785000233652020000916541001718311|2|1|1|abc'

// Foreign-state (RJ = 33) QR URL with a valid-looking p param
const RJ_QR_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica?p=33261003843785000233652020000916541001718311|2|1|1|abc'

// Malformed (no p param)
const MALFORMED_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica?x=foo'

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/notas (route logic)', () => {
  let client: SupabaseClient

  beforeEach(async () => {
    client = getClient()
    await clearTables(client)
    vi.clearAllMocks()
    vi.mocked(fetchNfceHtml).mockResolvedValue(fixtureHtml)
  })

  it('rejects foreign-state (RJ) URL with motivo mentioning São Paulo, never calls fetchNfceHtml', async () => {
    const result = await handlePostNota({ qrUrl: RJ_QR_URL }, client)
    expect(result.status).toBe('rejeitada')
    expect(result.motivo).toMatch(/São Paulo/i)
    expect(vi.mocked(fetchNfceHtml)).not.toHaveBeenCalled()
  })

  it('rejects malformed URL (no p param)', async () => {
    const result = await handlePostNota({ qrUrl: MALFORMED_URL }, client)
    expect(result.status).toBe('rejeitada')
    expect(vi.mocked(fetchNfceHtml)).not.toHaveBeenCalled()
  })

  it('returns ja_existe for a note already in DB, no new observations', async () => {
    // First save
    const first = await handlePostNota({ qrUrl: SP_QR_URL }, client)
    expect(first.status).toBe('criada')

    // Reset mock call count
    vi.mocked(fetchNfceHtml).mockClear()

    // Second save — should short-circuit
    const second = await handlePostNota({ qrUrl: SP_QR_URL }, client)
    expect(second.status).toBe('ja_existe')
    // fetchNfceHtml should not be called after notaExists returns true
    expect(vi.mocked(fetchNfceHtml)).not.toHaveBeenCalled()

    // Count observations: still 5
    const { count } = await client
      .from('observacao_preco')
      .select('*', { count: 'exact', head: true })
    expect(count).toBe(5)
  })

  it('returns rejeitada with motivo ~ indisponível when fetchNfceHtml throws, nothing persisted', async () => {
    vi.mocked(fetchNfceHtml).mockRejectedValue(new Error('HTTP 503'))
    const result = await handlePostNota({ qrUrl: SP_QR_URL }, client)
    expect(result.status).toBe('rejeitada')
    expect(result.motivo).toMatch(/indispon[íi]vel/i)

    // Nothing was persisted
    const { count } = await client
      .from('nota')
      .select('*', { count: 'exact', head: true })
    expect(count).toBe(0)
  })

  it('returns criada for a valid new SP URL (fetch stubbed)', async () => {
    const result = await handlePostNota({ qrUrl: SP_QR_URL }, client)
    expect(result.status).toBe('criada')
    expect(vi.mocked(fetchNfceHtml)).toHaveBeenCalledOnce()
  })
})
