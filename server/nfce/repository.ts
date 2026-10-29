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
import type { NfceData } from '../../shared/nfce/parse.js'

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
 * Sefaz portals (notably RJ, behind F5 Shape bot-defense) serve a block page
 * — HTTP 200, but with "bloqueia acessos..." instead of the note — to any
 * request whose User-Agent is missing or non-browser (curl, bare fetch). A
 * mainstream browser UA is a necessary first gate. It is NOT sufficient for RJ,
 * which also scores IP reputation and browser fingerprint; see
 * docs/spikes/rj-browser.md. We still treat the block page as a hard failure.
 */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/**
 * GETs the Sefaz NFC-e consult page and returns the HTML body as a string.
 * Throws if the response status is not 200 or if the request times out.
 */
export async function fetchNfceHtml(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  const origin = new URL(url).origin
  const cookies = new Map<string, string>()
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'pt-BR,pt;q=0.9',
          ...(cookies.size ? { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        },
      })
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(';')[0]
        const separator = pair.indexOf('=')
        if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1))
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location) throw new Error('Redirecionamento da Sefaz sem destino')
        const next = new URL(location, url)
        if (next.origin !== origin || next.username || next.password) {
          throw new Error('Redirecionamento da Sefaz para destino não permitido')
        }
        await response.body?.cancel()
        url = next.href
        continue
      }
      if (response.status !== 200) throw new Error(`Sefaz indisponível: resposta HTTP ${response.status}`)
      const html = await response.text()
      if (/bloqueia acessos provenientes|mensagem de bloqueio/i.test(html)) {
        throw new Error('SEFAZ_IP_BLOCKED')
      }
      return html
    }
    throw new Error('Limite de redirecionamentos da Sefaz excedido')
  } finally {
    clearTimeout(timer)
  }
}
