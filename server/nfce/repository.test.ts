/**
 * Integration tests for the NFC-e repository layer.
 * Requires local Supabase to be running (supabase start).
 *
 * Config (port-shifted in config.toml for this project):
 *   API URL : http://127.0.0.1:54331
 *   DB URL  : postgresql://postgres:postgres@127.0.0.1:54332/postgres
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { parseNfcePage } from './parse.js'
import { notaExists, saveNota } from './repository.js'

// ── Local Supabase connection ─────────────────────────────────────────────────

const SUPABASE_URL =
  process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331'
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_KEY ??
  'sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz'

function getClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// ── Fixture ───────────────────────────────────────────────────────────────────

const FIXTURE_PATH = join(
  import.meta.dirname,
  '../../spike/fixtures/35261003843785000233652020000916541001718311.html',
)
const fixtureHtml = readFileSync(FIXTURE_PATH, 'utf8')
const fixtureData = parseNfcePage(fixtureHtml)

// ── Helpers ───────────────────────────────────────────────────────────────────

async function clearTables(client: SupabaseClient) {
  // Delete in FK-safe order (children before parents)
  await client.from('observacao_preco').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('item_nota').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('nota').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await client.from('estabelecimento').delete().neq('id', '00000000-0000-0000-0000-000000000000')
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('repository (integration)', () => {
  let client: SupabaseClient

  beforeEach(async () => {
    client = getClient()
    await clearTables(client)
  })

  it('saveNota inserts 1 estabelecimento, 1 nota, 5 item_nota, 5 observacao_preco', async () => {
    await saveNota(client, fixtureData)

    const { count: estCount } = await client
      .from('estabelecimento')
      .select('*', { count: 'exact', head: true })
    expect(estCount).toBe(1)

    const { count: notaCount } = await client
      .from('nota')
      .select('*', { count: 'exact', head: true })
    expect(notaCount).toBe(1)

    const { count: itemCount } = await client
      .from('item_nota')
      .select('*', { count: 'exact', head: true })
    expect(itemCount).toBe(5)

    const { count: obsCount } = await client
      .from('observacao_preco')
      .select('*', { count: 'exact', head: true })
    expect(obsCount).toBe(5)
  })

  it('saveNota is idempotent: calling it twice yields still 1 nota and 5 observacoes', async () => {
    await saveNota(client, fixtureData)
    await saveNota(client, fixtureData)

    const { count: notaCount } = await client
      .from('nota')
      .select('*', { count: 'exact', head: true })
    expect(notaCount).toBe(1)

    const { count: obsCount } = await client
      .from('observacao_preco')
      .select('*', { count: 'exact', head: true })
    expect(obsCount).toBe(5)
  })

  it('never stores the CPF in any table', async () => {
    await saveNota(client, fixtureData)

    // Check every text column in every table for the CPF
    const tables = ['estabelecimento', 'nota', 'item_nota', 'observacao_preco'] as const

    for (const table of tables) {
      const { data } = await client.from(table).select('*')
      const json = JSON.stringify(data ?? [])
      expect(json, `Table ${table} should not contain CPF digits`).not.toContain('15074999731')
      expect(json, `Table ${table} should not contain formatted CPF`).not.toContain('150.749.997-31')
    }
  })

  it('notaExists returns true after save, false for unknown chave', async () => {
    expect(await notaExists(client, fixtureData.chaveAcesso)).toBe(false)
    await saveNota(client, fixtureData)
    expect(await notaExists(client, fixtureData.chaveAcesso)).toBe(true)
    expect(await notaExists(client, '00000000000000000000000000000000000000000000')).toBe(false)
  })
})
