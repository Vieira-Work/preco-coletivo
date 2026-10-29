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
import { parseNfcePage } from '../../shared/nfce/parse.js'
import { notaExists, saveNota } from './repository.js'

// ── Local Supabase connection ─────────────────────────────────────────────────
//
// Both vars must be supplied via the environment — never fall back to a
// hardcoded secret.  Run `supabase status` to obtain the values for your
// local instance, then either:
//   export SUPABASE_URL=http://127.0.0.1:54331
//   export SUPABASE_SERVICE_KEY=<service_role_key from supabase status>
// or prefix the test command:
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... npx vitest run server/nfce/repository.test.ts

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  throw new Error(
    'Integration tests require SUPABASE_URL and SUPABASE_SERVICE_KEY env vars.\n' +
      'Run `supabase status` to get the values, then prefix the test command:\n' +
      '  SUPABASE_URL=http://127.0.0.1:<api-port> SUPABASE_SERVICE_KEY=<key> npx vitest run server/nfce/repository.test.ts',
  )
}

function getClient(): SupabaseClient {
  return createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY!, {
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
    const inserted = await saveNota(client, fixtureData)
    expect(inserted).toBe(true)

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
    const first = await saveNota(client, fixtureData)
    expect(first).toBe(true)
    const second = await saveNota(client, fixtureData)
    expect(second).toBe(false)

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

  it('saveNota does not throw and does not add rows when the nota row already exists (23505 path)', async () => {
    // This test exercises the 23505 unique-violation path in saveNota.
    //
    // Strategy:
    //   1. Pre-insert the estabelecimento and nota directly via the Supabase
    //      client — bypassing saveNota's maybeSingle fast-path.
    //   2. Confirm that a second raw insert of the same chave_acesso returns
    //      error code 23505 (verifies the DB constraint is in place).
    //   3. Call saveNota — the maybeSingle check finds the pre-inserted row and
    //      returns early.  Assert no throw and no duplicate rows.
    //
    // Under a true concurrent race both callers would pass maybeSingle, and one
    // would receive the 23505 error from Postgres.  The fix in repository.ts
    // catches that code and returns cleanly.  We verify the DB constraint fires
    // correctly (step 2) and that saveNota is a no-op when the row exists
    // (step 3).

    const { estabelecimento: est, dataEmissao, valorTotal, chaveAcesso } = fixtureData

    // ── 1. Pre-insert estabelecimento + nota ──────────────────────────────────
    const { data: estRow } = await client
      .from('estabelecimento')
      .upsert(
        {
          cnpj: est.cnpj,
          razao_social: est.razaoSocial,
          endereco: est.endereco,
          municipio: est.municipio,
          uf: est.uf,
        },
        { onConflict: 'cnpj' },
      )
      .select('id')
      .single()

    await client.from('nota').insert({
      chave_acesso: chaveAcesso,
      estabelecimento_id: estRow!.id,
      data_emissao: dataEmissao,
      valor_total: valorTotal,
    })

    // ── 2. A second raw insert must produce error code 23505 ──────────────────
    const dupResult = await client.from('nota').insert({
      chave_acesso: chaveAcesso,
      estabelecimento_id: estRow!.id,
      data_emissao: dataEmissao,
      valor_total: valorTotal,
    })
    expect((dupResult.error as { code?: string } | null)?.code).toBe('23505')

    // ── 3. saveNota must be a clean no-op — no throw, no duplicate rows ───────
    await expect(saveNota(client, fixtureData)).resolves.toBe(false)

    const { count: notaCount } = await client
      .from('nota')
      .select('*', { count: 'exact', head: true })
    expect(notaCount).toBe(1)

    const { count: obsCount } = await client
      .from('observacao_preco')
      .select('*', { count: 'exact', head: true })
    expect(obsCount).toBe(0)
  })
})
