import type { FeatureCollection, Geometry } from 'geojson'

export interface Estado {
  /** Código IBGE da UF (usado nas malhas e localidades). */
  codigo: string
  sigla: string
  nome: string
}

/** Os 27 estados (26 + DF), ordenados por nome para o seletor. */
export const ESTADOS: Estado[] = [
  { codigo: '12', sigla: 'AC', nome: 'Acre' },
  { codigo: '27', sigla: 'AL', nome: 'Alagoas' },
  { codigo: '16', sigla: 'AP', nome: 'Amapá' },
  { codigo: '13', sigla: 'AM', nome: 'Amazonas' },
  { codigo: '29', sigla: 'BA', nome: 'Bahia' },
  { codigo: '23', sigla: 'CE', nome: 'Ceará' },
  { codigo: '53', sigla: 'DF', nome: 'Distrito Federal' },
  { codigo: '32', sigla: 'ES', nome: 'Espírito Santo' },
  { codigo: '52', sigla: 'GO', nome: 'Goiás' },
  { codigo: '21', sigla: 'MA', nome: 'Maranhão' },
  { codigo: '51', sigla: 'MT', nome: 'Mato Grosso' },
  { codigo: '50', sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { codigo: '31', sigla: 'MG', nome: 'Minas Gerais' },
  { codigo: '15', sigla: 'PA', nome: 'Pará' },
  { codigo: '25', sigla: 'PB', nome: 'Paraíba' },
  { codigo: '41', sigla: 'PR', nome: 'Paraná' },
  { codigo: '26', sigla: 'PE', nome: 'Pernambuco' },
  { codigo: '22', sigla: 'PI', nome: 'Piauí' },
  { codigo: '33', sigla: 'RJ', nome: 'Rio de Janeiro' },
  { codigo: '24', sigla: 'RN', nome: 'Rio Grande do Norte' },
  { codigo: '43', sigla: 'RS', nome: 'Rio Grande do Sul' },
  { codigo: '11', sigla: 'RO', nome: 'Rondônia' },
  { codigo: '14', sigla: 'RR', nome: 'Roraima' },
  { codigo: '42', sigla: 'SC', nome: 'Santa Catarina' },
  { codigo: '35', sigla: 'SP', nome: 'São Paulo' },
  { codigo: '28', sigla: 'SE', nome: 'Sergipe' },
  { codigo: '17', sigla: 'TO', nome: 'Tocantins' },
]

export function estadoPorSigla(sigla: string): Estado | undefined {
  return ESTADOS.find(estado => estado.sigla === sigla)
}

/** Nome do estado pela sigla; devolve a própria sigla se desconhecida. */
export function nomeDoEstado(sigla: string): string {
  return estadoPorSigla(sigla)?.nome ?? sigla
}

/** URL da malha de municípios (GeoJSON) de uma UF no IBGE. */
export function malhaUrl(codigo: string): string {
  return `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${codigo}?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio`
}

/** URL da lista de municípios (nomes) de uma UF no IBGE. */
export function municipiosUrl(codigo: string): string {
  return `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${codigo}/municipios`
}

export interface MunicipioIBGE {
  id: number
  nome: string
}

/**
 * Associa o nome de cada município à sua geometria pelo `codarea` (código IBGE),
 * como descrito no README dos mapas. Não muta a coleção recebida.
 */
export function joinMunicipios(geo: FeatureCollection<Geometry>, municipios: MunicipioIBGE[]): FeatureCollection<Geometry> {
  const nomePorCodigo = new Map(municipios.map(municipio => [String(municipio.id), municipio.nome]))
  return {
    ...geo,
    features: geo.features.map(feature => ({
      ...feature,
      properties: { ...feature.properties, nome: nomePorCodigo.get(String(feature.properties?.codarea ?? '')) ?? '' },
    })),
  }
}
