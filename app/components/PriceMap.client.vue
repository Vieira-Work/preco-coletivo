<template>
  <section class="map-panel" aria-labelledby="map-title">
    <div class="map-heading"><div><h2 id="map-title">Um retrato de {{ stateName }}.</h2><p>{{ hasSearched ? 'Onde estão os registros desta busca' : 'Explore os municípios do estado' }}</p></div><button type="button" class="map-reset" @click="reset">Ver estado inteiro</button></div>
    <div class="map-container"><div ref="container" class="state-map" :aria-label="`Mapa interativo dos municípios de ${stateName}. Use também o filtro de município na lista de resultados.`" :aria-busy="loading"></div><p v-if="loading" class="map-message" role="status">Carregando mapa de {{ stateName }}…</p><div v-else-if="failed" class="map-message" role="alert"><p>Não foi possível abrir o mapa.</p><button class="button button-secondary" @click="loadMap">Tentar novamente</button></div></div>
    <div class="map-legend" aria-label="Legenda: quantidade de registros"><span><i class="legend-none"></i>Sem registros nesta busca</span><span><i class="legend-light"></i>1–4</span><span><i class="legend-medium"></i>5–19</span><span><i class="legend-dark"></i>20 ou mais</span></div>
    <p class="map-footnote">A cor indica quantidade de registros, não preço. Clique em um município para filtrar. Limites: <a href="https://servicodados.ibge.gov.br/api/docs/malhas?versao=3" target="_blank" rel="noopener noreferrer">IBGE</a>.</p>
  </section>
</template>
<script setup lang="ts">
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { FeatureCollection, Feature, Geometry } from 'geojson'
import { cityKey } from '#shared/buscar/exploration'
import { nomeDoEstado, estadoPorSigla, malhaUrl, municipiosUrl, joinMunicipios, type MunicipioIBGE } from '#shared/buscar/estados'
const props = defineProps<{ uf: string; counts: Record<string, number>; selected: string; hasSearched: boolean }>()
const stateName = computed(() => nomeDoEstado(props.uf))
const emit = defineEmits<{ select: [city: string] }>()
const container = ref<HTMLElement | null>(null)
const loading = ref(true)
const failed = ref(false)
let map: L.Map | undefined
let layer: L.GeoJSON | undefined
let observer: ResizeObserver | undefined
let disposed = false
let loadVersion = 0
// Geografia por UF: SP e RJ vêm empacotadas (rápidas, offline); as demais são
// buscadas do IBGE sob demanda e mantidas em cache para não rebaixar ao reabrir.
const geoCache = new Map<string, FeatureCollection<Geometry>>()
async function geographyFor(uf: string): Promise<FeatureCollection<Geometry>> {
  const cached = geoCache.get(uf)
  if (cached) return cached
  let geo: FeatureCollection<Geometry>
  if (uf === 'SP') geo = (await import('~/assets/maps/sao-paulo-municipios.json')).default as FeatureCollection<Geometry>
  else if (uf === 'RJ') geo = (await import('~/assets/maps/rio-de-janeiro-municipios.json')).default as FeatureCollection<Geometry>
  else {
    const codigo = estadoPorSigla(uf)?.codigo
    if (!codigo) throw new Error(`UF desconhecida: ${uf}`)
    const [malha, municipios] = await Promise.all([
      $fetch<FeatureCollection<Geometry>>(malhaUrl(codigo)),
      $fetch<MunicipioIBGE[]>(municipiosUrl(codigo)),
    ])
    geo = joinMunicipios(malha, municipios)
  }
  geoCache.set(uf, geo)
  return geo
}
function fill(count: number) { return count >= 20 ? '#245c40' : count >= 5 ? '#77a46e' : count > 0 ? '#c8df91' : '#e7ebdf' }
function style(feature?: Feature) {
  const name = String(feature?.properties?.nome ?? '')
  const selected = props.selected && cityKey(props.selected) === cityKey(name)
  return { fillColor: fill(props.counts[cityKey(name)] ?? 0), fillOpacity: 1, color: selected ? '#132d20' : '#a9b99b', weight: selected ? 3 : .65 }
}
function refresh() {
  layer?.setStyle(style)
  layer?.eachLayer(item => {
    const polygon = item as L.Polygon & { feature: Feature }
    const name = String(polygon.feature.properties?.nome ?? '')
    const count = props.counts[cityKey(name)] ?? 0
    const content = document.createElement('span')
    content.textContent = `${name} · ${count} ${count === 1 ? 'registro' : 'registros'}`
    polygon.unbindTooltip().bindTooltip(content, { sticky: true })
    if (props.selected && cityKey(name) === cityKey(props.selected)) polygon.bringToFront()
  })
}
function reset() { emit('select', ''); if (layer) map?.fitBounds(layer.getBounds(), { padding: [20, 20], animate: false }) }
async function loadMap() {
  if (!container.value) return
  const version = ++loadVersion
  loading.value = true; failed.value = false
  try {
    const geo = await geographyFor(props.uf)
    if (disposed || version !== loadVersion) return
    if (!map) {
      map = L.map(container.value, { zoomControl: true, attributionControl: false, scrollWheelZoom: false, minZoom: 4, maxZoom: 12, zoomSnap: .25, keyboard: true })
      observer = new ResizeObserver(() => { map?.invalidateSize(); if (layer && !props.selected) map?.fitBounds(layer.getBounds(), { padding: [20, 20], animate: false }) })
      observer.observe(container.value)
    }
    if (layer) map.removeLayer(layer)
    layer = L.geoJSON(geo, { style, onEachFeature(feature, polygon) { polygon.on('click', () => emit('select', String(feature.properties?.nome ?? ''))) } }).addTo(map)
    refresh()
    map.fitBounds(layer.getBounds(), { padding: [20, 20], animate: false })
  } catch { if (!disposed && version === loadVersion) failed.value = true } finally { if (!disposed && version === loadVersion) loading.value = false }
}
watch(() => props.uf, loadMap)
watch(() => props.counts, refresh)
watch(() => props.selected, () => {
  refresh()
  if (!props.selected) { if (layer) map?.fitBounds(layer.getBounds(), { padding: [20, 20], animate: false }); return }
  layer?.eachLayer(item => {
    const polygon = item as L.Polygon & { feature: Feature }
    if (cityKey(String(polygon.feature.properties?.nome ?? '')) === cityKey(props.selected)) map?.fitBounds(polygon.getBounds(), { padding: [60, 60], maxZoom: 9, animate: false })
  })
})
onMounted(async () => {
  // Nuxt client-only components attach template refs after their first mount.
  await nextTick()
  loadMap()
})
onBeforeUnmount(() => { disposed = true; observer?.disconnect(); map?.remove() })
</script>
