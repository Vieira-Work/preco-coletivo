export interface HistoricoPoint {
  data: string
  valorUnitario: number
}

export interface PrecoResultado {
  descricao: string
  estabelecimentoRazaoSocial: string
  municipio: string
  uf: string
  historico: HistoricoPoint[]
}

export function cityKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ')
}

export function chronological(points: HistoricoPoint[]): HistoricoPoint[] {
  return points.filter(point => Number.isFinite(point.valorUnitario) && Number.isFinite(Date.parse(point.data)))
    .slice().sort((a, b) => Date.parse(a.data) - Date.parse(b.data))
}

export function cityCounts(results: PrecoResultado[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const result of results) {
    const key = cityKey(result.municipio)
    if (key) counts[key] = (counts[key] ?? 0) + result.historico.length
  }
  return counts
}

export function priceChange(points: HistoricoPoint[]): number | null {
  const sorted = chronological(points)
  if (sorted.length < 2 || sorted[0]!.valorUnitario <= 0) return null
  return ((sorted.at(-1)!.valorUnitario / sorted[0]!.valorUnitario) - 1) * 100
}

export function resultsForState(results: PrecoResultado[], uf: string): PrecoResultado[] {
  return results.filter(result => result.uf === uf)
}
