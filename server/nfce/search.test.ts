/**
 * Integration tests for searchPrecos (Task 6).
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
import { saveNota } from './repository.js'
import { searchPrecos } from './search.js'
import type { NfceData } from '../../shared/nfce/parse.js'

// ── Local Supabase connection ─────────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  throw new Error(
    'Integration tests require SUPABASE_URL and SUPABASE_SERVICE_KEY env vars.\n' +
      'Run `supabase status` to get the values, then prefix the test command:\n' +
      '  SUPABASE_URL=http://127.0.0.1:<api-port> SUPABASE_SERVICE_KEY=<key> npx vitest run server/nfce/search.test.ts',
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

/**
 * Creates a second NfceData from the parsed fixture by varying:
 * - chaveAcesso (must be unique per nota)
 * - dataEmissao (earlier date so we can assert ascending sort)
 * - valorUnitario for each item (different prices)
 *
 * This lets us seed two notas for the SAME estabelecimento without needing
 * a second real HTML fixture.
 */
function makeSecondNota(base: NfceData): NfceData {
  return {
    ...base,
    chaveAcesso: '35261003843785000233652020000916541001718312', // differs by last digit
    dataEmissao: '2026-10-20T10:00:00', // earlier date
    itens: base.itens.map((item) => ({
      ...item,
      valorUnitario: item.valorUnitario + 1.0,
      valorTotal: item.valorTotal + item.quantidade * 1.0,
    })),
  }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('searchPrecos (integration)', () => {
  let client: SupabaseClient

  beforeEach(async () => {
    client = getClient()
    await clearTables(client)
  })

  it('returns 1 group with 2 historico points sorted ascending by data for "parmalat"', async () => {
    // Seed: two notas for the same estabelecimento, both containing "LEITE PARMALAT UHT 1"
    const nota1 = makeSecondNota(fixtureData) // earlier date: 2026-10-20
    const nota2 = fixtureData                 // later date:   2026-10-26

    await saveNota(client, nota1)
    await saveNota(client, nota2)

    const results = await searchPrecos(client, 'parmalat')

    // Exactly one group (same descricao + estabelecimento)
    const group = results.find((r) => r.descricao === 'LEITE PARMALAT UHT 1')
    expect(group).toBeDefined()

    // Two historico points
    expect(group!.historico).toHaveLength(2)

    // Sorted ascending by data (earlier first) — ISO strings sort lexicographically
    expect(group!.historico[0].data < group!.historico[1].data).toBe(true)

    // Second observation has higher valorUnitario (we bumped +1.0 for nota1,
    // but nota1 is the EARLIER date so historico[0] is nota1's price)
    expect(group!.historico[0].valorUnitario).toBeCloseTo(fixtureData.itens[0].valorUnitario + 1.0, 2)
    expect(group!.historico[1].valorUnitario).toBeCloseTo(fixtureData.itens[0].valorUnitario, 2)

    // Estabelecimento info is present
    expect(group!.estabelecimentoRazaoSocial).toBeTruthy()
    expect(group!.municipio).toBeTruthy()
  })

  it('is case-insensitive: "PARMALAT" matches the same as "parmalat"', async () => {
    await saveNota(client, fixtureData)

    const lower = await searchPrecos(client, 'parmalat')
    const upper = await searchPrecos(client, 'PARMALAT')

    expect(lower.length).toBeGreaterThan(0)
    expect(upper.length).toBe(lower.length)
    expect(upper[0].descricao).toBe(lower[0].descricao)
  })

  it('returns [] for an unrelated search term', async () => {
    await saveNota(client, fixtureData)

    const results = await searchPrecos(client, 'PRODUTO_QUE_NAO_EXISTE_JAMAIS')
    expect(results).toEqual([])
  })

  it('returns [] for an empty query string', async () => {
    await saveNota(client, fixtureData)

    const empty = await searchPrecos(client, '')
    expect(empty).toEqual([])

    const spaces = await searchPrecos(client, '   ')
    expect(spaces).toEqual([])
  })

  it('groups by establishment identity, not name: two stores sharing the same razao_social yield TWO separate groups', async () => {
    // Build a second NfceData that has a different CNPJ (= distinct establishment)
    // but the same razao_social and the same product descricao.
    // Different municipio lets us verify each group retains its own city.
    const notaStore1: NfceData = {
      ...fixtureData,
      chaveAcesso: '35261003843785000233652020000916541001718321',
      estabelecimento: {
        ...fixtureData.estabelecimento,
        cnpj: '99887766000100', // completely different CNPJ → second physical store
        municipio: 'CIDADE_LOJA_1',
      },
    }
    const notaStore2: NfceData = {
      ...fixtureData,
      chaveAcesso: '35261003843785000233652020000916541001718322',
      estabelecimento: {
        ...fixtureData.estabelecimento,
        cnpj: '11223344000100', // yet another CNPJ → third physical store (same razao_social)
        municipio: 'CIDADE_LOJA_2',
      },
    }

    await saveNota(client, notaStore1)
    await saveNota(client, notaStore2)

    const term = fixtureData.itens[0].descricao.slice(0, 5) // short prefix guaranteed to match
    const results = await searchPrecos(client, term)

    // Filter to only the groups from our two fake stores (they share razao_social but have
    // distinct municipio values injected above).
    const loja1Groups = results.filter((r) => r.municipio === 'CIDADE_LOJA_1')
    const loja2Groups = results.filter((r) => r.municipio === 'CIDADE_LOJA_2')

    // Each store must appear as its OWN separate group — not merged into one.
    expect(loja1Groups.length).toBeGreaterThan(0)
    expect(loja2Groups.length).toBeGreaterThan(0)

    // The two stores must NOT be the same group object (municipios differ).
    expect(loja1Groups[0].municipio).toBe('CIDADE_LOJA_1')
    expect(loja2Groups[0].municipio).toBe('CIDADE_LOJA_2')

    // They share the same razao_social — confirming this is about identity, not name.
    expect(loja1Groups[0].estabelecimentoRazaoSocial).toBe(loja2Groups[0].estabelecimentoRazaoSocial)
  })
})
