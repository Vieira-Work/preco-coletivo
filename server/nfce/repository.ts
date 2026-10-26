/**
 * Data-access layer for NFC-e ingestion.
 *
 * All functions accept an already-constructed SupabaseClient so they remain
 * framework-agnostic and easy to test in isolation (just pass a client built
 * from the service-role key against local Supabase).
 *
 * The service-role key is NEVER imported or referenced here.  The caller
 * is responsible for providing a properly scoped client.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { NfceData } from './parse.js'

// ── notaExists ────────────────────────────────────────────────────────────────

/**
 * Returns true if a nota with the given chave_acesso already exists in the DB.
 * Uses the service-role client (bypasses RLS).
 */
export async function notaExists(
  client: SupabaseClient,
  chaveAcesso: string,
): Promise<boolean> {
  const { count, error } = await client
    .from('nota')
    .select('id', { count: 'exact', head: true })
    .eq('chave_acesso', chaveAcesso)

  if (error) {
    throw new Error(`notaExists query failed: ${error.message}`)
  }

  return (count ?? 0) > 0
}

// ── saveNota ──────────────────────────────────────────────────────────────────

/**
 * Persists a parsed NFC-e into the DB.
 *
 * Write order:
 *   1. Upsert estabelecimento by CNPJ (returns the row id).
 *   2. Insert nota (chave_acesso unique — throws if duplicate; callers must
 *      call notaExists first to short-circuit cleanly).
 *   3. Insert all item_nota rows, collecting their IDs.
 *   4. Insert one observacao_preco per item (denormalises descricao,
 *      valor_unitario, data from nota.data_emissao, and estabelecimento_id).
 *
 * Idempotent via the caller: if notaExists returns true the route skips
 * saveNota entirely, so no new rows are ever created.
 *
 * CPF anonymisation: NfceData (produced by parseNfcePage) never contains the
 * consumer CPF.  This function writes exactly what it receives — no CPF is
 * stored.
 */
export async function saveNota(
  client: SupabaseClient,
  data: NfceData,
): Promise<boolean> {
  const { estabelecimento: est, itens, valorTotal, dataEmissao, chaveAcesso } = data

  // ── 1. Upsert estabelecimento ─────────────────────────────────────────────
  const { data: estRow, error: estErr } = await client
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

  if (estErr || !estRow) {
    throw new Error(`saveNota: upsert estabelecimento failed: ${estErr?.message}`)
  }

  const estabelecimentoId: string = estRow.id

  // ── 2. Insert nota (no-op if already exists — idempotency guard) ──────────
  // Check for existing nota first; if found, the function is a no-op.
  const { data: existingNota } = await client
    .from('nota')
    .select('id')
    .eq('chave_acesso', chaveAcesso)
    .maybeSingle()

  if (existingNota) {
    // Already persisted — nothing to do.
    return false
  }

  const { data: notaRow, error: notaErr } = await client
    .from('nota')
    .insert({
      chave_acesso: chaveAcesso,
      estabelecimento_id: estabelecimentoId,
      data_emissao: dataEmissao,
      valor_total: valorTotal,
    })
    .select('id')
    .single()

  if (notaErr) {
    // Postgres unique-violation code 23505 means a concurrent submission beat us
    // to it.  The DB constraint is the authoritative dedup guard — treat this as
    // a clean no-op (note already exists) rather than an error.
    if ((notaErr as { code?: string }).code === '23505') {
      return false
    }
    throw new Error(`saveNota: insert nota failed: ${notaErr.message}`)
  }

  if (!notaRow) {
    throw new Error('saveNota: insert nota returned no row')
  }

  const notaId: string = notaRow.id

  // ── 3. Insert item_nota rows ──────────────────────────────────────────────
  const { data: itemRows, error: itemErr } = await client
    .from('item_nota')
    .insert(
      itens.map((item) => ({
        nota_id: notaId,
        descricao: item.descricao,
        codigo_interno: item.codigoInterno,
        quantidade: item.quantidade,
        unidade: item.unidade,
        valor_unitario: item.valorUnitario,
        valor_total: item.valorTotal,
      })),
    )
    .select('id')

  if (itemErr || !itemRows) {
    throw new Error(`saveNota: insert item_nota failed: ${itemErr?.message}`)
  }

  // ── 4. Insert observacao_preco rows (one per item) ────────────────────────
  const { error: obsErr } = await client.from('observacao_preco').insert(
    itemRows.map((row, i) => ({
      item_nota_id: row.id,
      estabelecimento_id: estabelecimentoId,
      descricao: itens[i].descricao,
      valor_unitario: itens[i].valorUnitario,
      data: dataEmissao,
    })),
  )

  if (obsErr) {
    throw new Error(`saveNota: insert observacao_preco failed: ${obsErr.message}`)
  }

  return true
}

// ── fetchNfceHtml ─────────────────────────────────────────────────────────────

/** Timeout for Sefaz scrape requests (10 seconds). */
const FETCH_TIMEOUT_MS = 10_000

/**
 * GETs the Sefaz NFC-e consult page and returns the HTML body as a string.
 * Throws if the response status is not 200 or if the request times out.
 */
export async function fetchNfceHtml(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(url, { signal: controller.signal })
  } catch (err) {
    throw new Error(
      `Sefaz indisponível: falha ao conectar (${(err as Error).message})`,
    )
  } finally {
    clearTimeout(timer)
  }

  if (response.status !== 200) {
    throw new Error(
      `Sefaz indisponível: resposta HTTP ${response.status}`,
    )
  }

  return response.text()
}
