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

import type { PrecoResultado } from '../../shared/buscar/exploration'
export type { PrecoResultado } from '../../shared/buscar/exploration'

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
      estabelecimento_id,
      estabelecimento:estabelecimento_id (
        razao_social,
        municipio,
        uf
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

  // ── Group by (descricao, estabelecimento_id) ──────────────────────────────

  // Map key: `${descricao}||${estabelecimentoId}` — groups by physical store
  // identity, not by name, so two franchise units with identical razao_social
  // remain separate groups (as they should be in a price-comparison app).
  const groups = new Map<string, PrecoResultado>()

  for (const row of data) {
    const est = row.estabelecimento as { razao_social: string; municipio: string; uf: string } | null
    const razaoSocial = est?.razao_social ?? ''
    const municipio = est?.municipio ?? ''
    const estabelecimentoId = (row.estabelecimento_id as string) ?? ''
    const key = `${row.descricao}||${estabelecimentoId}`

    let group = groups.get(key)
    if (!group) {
      group = {
        descricao: row.descricao as string,
        estabelecimentoRazaoSocial: razaoSocial,
        municipio,
        uf: est?.uf ?? '',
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
