/**
 * Price-history query (read side — Task 6).
 *
 * Accepts an already-constructed SupabaseClient (service-role) so this module
 * remains framework-agnostic and easy to test in isolation.
 *
 * The service-role key is NEVER imported or referenced here.
 * The caller is responsible for providing a properly scoped client.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

// ── Public types ──────────────────────────────────────────────────────────────

export interface PrecoResultado {
  descricao: string
  estabelecimentoRazaoSocial: string
  municipio: string
  historico: { data: string; valorUnitario: number }[]
}

// ── searchPrecos ───────────────────────────────────────────────────────────────

/**
 * Returns price history per (descricao, estabelecimento) group for all
 * observacao_preco rows whose descricao contains `q` (case-insensitive
 * substring match).
 *
 * - Empty or whitespace-only `q` returns `[]` immediately.
 * - Each group's `historico` is sorted ascending by `data`.
 */
export async function searchPrecos(
  client: SupabaseClient,
  q: string,
): Promise<PrecoResultado[]> {
  if (!q || q.trim().length === 0) {
    return []
  }

  const term = q.trim()

  // Fetch matching rows joined with estabelecimento for razao_social / municipio.
  // ilike performs a case-insensitive LIKE on the server side.
  const { data, error } = await client
    .from('observacao_preco')
    .select(
      `
      descricao,
      valor_unitario,
      data,
      estabelecimento:estabelecimento_id (
        razao_social,
        municipio
      )
    `,
    )
    .ilike('descricao', `%${term}%`)
    .order('data', { ascending: true })

  if (error) {
    throw new Error(`searchPrecos query failed: ${error.message}`)
  }

  if (!data || data.length === 0) {
    return []
  }

  // ── Group by (descricao, estabelecimento.razao_social) ────────────────────

  // Map key: `${descricao}||${razaoSocial}` — the pipe-pipe separator is
  // unlikely to appear in either field and keeps grouping deterministic.
  const groups = new Map<string, PrecoResultado>()

  for (const row of data) {
    const est = row.estabelecimento as { razao_social: string; municipio: string } | null
    const razaoSocial = est?.razao_social ?? ''
    const municipio = est?.municipio ?? ''
    const key = `${row.descricao}||${razaoSocial}`

    let group = groups.get(key)
    if (!group) {
      group = {
        descricao: row.descricao as string,
        estabelecimentoRazaoSocial: razaoSocial,
        municipio,
        historico: [],
      }
      groups.set(key, group)
    }

    group.historico.push({
      data: row.data as string,
      valorUnitario: row.valor_unitario as number,
    })
  }

  // historico is already ascending because we used .order('data', ascending: true)
  return Array.from(groups.values())
}
