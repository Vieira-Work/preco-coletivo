<template>
  <main class="search-page exploration-page wrap">
    <section class="explore-intro">
      <div><p class="eyebrow">Cada nota desenha essa história</p><h1>Os preços têm história.<br>Explore a sua região.</h1></div>
      <p>Encontre registros de compras reais e veja como os preços mudaram em cada estabelecimento.</p>
    </section>

    <form class="search-form explore-search" role="search" @submit.prevent="search">
      <label for="searchInput">Qual produto você quer consultar?</label>
      <div class="input-row">
        <input id="searchInput" v-model="query" type="search" placeholder="Ex.: leite, arroz, café…" :disabled="loading" required>
        <button class="button button-primary" :disabled="!query.trim() || loading">{{ loading ? 'Buscando…' : 'Buscar' }} <span aria-hidden="true">→</span></button>
      </div>
      <div class="search-suggestions"><span>Experimente:</span><button v-for="term in ['Leite', 'Arroz', 'Café', 'Feijão']" :key="term" type="button" :disabled="loading" @click="searchFor(term)">{{ term }}</button></div>
    </form>

    <div v-if="loading" class="msg msg-info loading-indicator" role="status"><span class="spinner" aria-hidden="true"></span>Consultando os preços compartilhados…</div>
    <p v-else-if="error" class="msg msg-error" role="alert">{{ error }}</p>

    <section v-if="searched" class="explore-summary" aria-label="Resumo dos resultados" aria-live="polite">
      <div><strong>{{ results.length }}</strong><span>{{ results.length === 1 ? 'produto por loja' : 'produtos por loja' }}</span></div>
      <div><strong>{{ observationCount }}</strong><span>{{ observationCount === 1 ? 'compra registrada' : 'compras registradas' }}</span></div>
      <div><strong>{{ municipalities.length }}</strong><span>{{ municipalities.length === 1 ? 'município informado' : 'municípios informados' }}</span></div>
      <p>Resultados para <strong>“{{ lastQuery }}”</strong><br>Preços históricos, compartilhados pela comunidade.</p>
    </section>

    <div class="mobile-view-switch" role="group" aria-label="Visualização dos resultados"><button :aria-pressed="mobileView === 'map'" @click="mobileView = 'map'">Mapa do estado</button><button :aria-pressed="mobileView === 'list'" @click="mobileView = 'list'">Lista e gráficos{{ searched ? ` (${visibleResults.length})` : '' }}</button></div>

    <div class="explore-layout" :class="`mobile-show-${mobileView}`">
      <div class="explore-map-column">
        <ClientOnly><PriceMap :counts="counts" :selected="selectedCity" :has-searched="searched" @select="selectCity" /><template #fallback><div class="map-placeholder" role="status">Preparando mapa de São Paulo…</div></template></ClientOnly>
        <div v-if="selectedCity" class="map-selection" role="status"><p><strong>{{ selectedCity }}</strong><span>{{ visibleResults.length }} {{ visibleResults.length === 1 ? 'resultado nesta busca' : 'resultados nesta busca' }}</span></p><button @click="mobileView = 'list'">Ver registros →</button></div>
        <div class="map-context"><span aria-hidden="true">↗</span><p><strong>O mapa cresce com a gente.</strong> Municípios claros ainda não têm registros nesta busca. Sua próxima nota pode começar uma nova história.</p><NuxtLink to="/#contribuir">Contribuir com uma nota</NuxtLink></div>
      </div>

      <section class="explore-results" aria-labelledby="results-title">
        <div class="explore-results-heading"><h2 id="results-title">{{ searched ? 'Os registros encontrados' : 'Sua próxima descoberta' }}</h2><p>{{ selectedCity || 'Todos os municípios com registros' }}</p></div>
        <div class="city-filter"><label for="cityFilter">Filtrar por município</label><div class="city-filter-row"><select id="cityFilter" v-model="selectedCity"><option value="">Todos os municípios</option><option v-if="selectedCity && !municipalities.includes(selectedCity)" :value="selectedCity">{{ selectedCity }}</option><option v-for="city in municipalities" :key="city" :value="city">{{ city }}</option></select><button v-if="selectedCity" class="clear-filter" @click="selectedCity = ''">Limpar</button></div></div>

        <div v-if="!searched" class="explore-empty"><span class="empty-symbol" aria-hidden="true"><span></span><span></span><span></span></span><h3>Uma busca. Muitas histórias.</h3><p>Digite um produto para encontrar preços registrados, explorar os municípios e acompanhar a evolução em cada loja.</p><p class="small-note">Sem conta, sem cadastro. Só informação compartilhada.</p></div>
        <div v-else-if="visibleResults.length === 0" class="explore-empty" role="status"><h3>{{ selectedCity ? `Ainda sem registros em ${selectedCity}.` : `Ainda não encontramos “${lastQuery}”.` }}</h3><p>{{ selectedCity ? 'Escolha outro município ou remova o filtro para ver todos os resultados.' : 'Tente uma palavra mais curta ou outro nome para o produto.' }}</p><button v-if="selectedCity" class="button button-secondary" @click="selectedCity = ''">Ver todos os municípios</button><NuxtLink v-else class="button button-secondary" to="/#contribuir">Contribuir com uma nota ↗</NuxtLink></div>

        <div v-else class="explore-cards">
          <article v-for="(item, idx) in visibleResults" :key="`${lastQuery}-${item.municipio}-${item.estabelecimentoRazaoSocial}-${item.descricao}-${idx}`" class="price-card">
            <div class="result-location"><span>{{ item.municipio || 'Município não informado' }}</span><button v-if="item.municipio" type="button" @click="showOnMap(item.municipio)">Ver no mapa ↗</button></div>
            <h3 class="product-name">{{ item.descricao }}</h3><p class="store-name">{{ item.estabelecimentoRazaoSocial }}</p>
            <div v-if="item.historico.length" class="latest-price"><div><small>Último preço · valor unitário</small><strong>{{ formatBRL(item.historico[0]!.valorUnitario) }}</strong></div><time :datetime="item.historico[0]!.data">{{ formatDate(item.historico[0]!.data) }}</time></div>
            <ClientOnly><PriceHistory :history="item.historico" :product="item.descricao" /><template #fallback><p class="chart-note">Preparando histórico de preços…</p></template></ClientOnly>
            <details v-if="item.historico.length"><summary>Ver valores das {{ item.historico.length }} {{ item.historico.length === 1 ? 'compra' : 'compras' }}</summary><table class="history-table"><caption class="sr-only">Histórico de {{ item.descricao }} em {{ item.estabelecimentoRazaoSocial }}</caption><thead><tr><th scope="col">Data da compra</th><th scope="col">Preço unitário</th></tr></thead><tbody><tr v-for="(point, i) in item.historico" :key="i"><td>{{ formatDate(point.data) }}</td><td>{{ formatBRL(point.valorUnitario) }}</td></tr></tbody></table></details>
          </article>
        </div>
      </section>
    </div>
    <p class="disclaimer explore-disclaimer">Cada histórico corresponde à descrição do produto em uma loja. Produtos de marcas, tamanhos e unidades diferentes ainda não são normalizados entre estabelecimentos. O mapa mostra o município, não o endereço exato do mercado. Os preços podem ter mudado desde a compra.</p>
  </main>
</template>

<script setup lang="ts">
import { formatBRL, formatDate } from '#shared/buscar/format'
import { cityCounts, cityKey, chronological, type PrecoResultado } from '#shared/buscar/exploration'
useHead({ title: 'Explore os preços | Preço Coletivo' })
// Base da API: relativa no site; a URL hospedada quando rodando no app.
const apiBase = useRuntimeConfig().public.apiBase
const query = ref('')
const lastQuery = ref('')
const loading = ref(false)
const searched = ref(false)
const error = ref('')
const results = ref<PrecoResultado[]>([])
const selectedCity = ref('')
const mobileView = ref<'map' | 'list'>('map')
const counts = computed(() => cityCounts(results.value))
const municipalities = computed(() => [...new Set(results.value.map(item => item.municipio).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')))
const observationCount = computed(() => results.value.reduce((sum, item) => sum + item.historico.length, 0))
const visibleResults = computed(() => selectedCity.value ? results.value.filter(item => cityKey(item.municipio) === cityKey(selectedCity.value)) : results.value)
function selectCity(city: string) { selectedCity.value = city }
function showOnMap(city: string) { selectedCity.value = city; mobileView.value = 'map'; document.querySelector('.explore-layout')?.scrollIntoView({ block: 'start', behavior: 'instant' }) }
function searchFor(term: string) { query.value = term; search() }
async function search() {
  const term = query.value.trim()
  if (!term || loading.value) return
  error.value = ''; loading.value = true
  try {
    const data = await $fetch<PrecoResultado[]>(`${apiBase}/api/precos`, { query: { q: term } })
    results.value = data.map(item => ({ ...item, historico: chronological(item.historico).reverse() }))
    selectedCity.value = ''; lastQuery.value = term; searched.value = true
    mobileView.value = 'list'
  } catch { error.value = 'Não foi possível consultar os preços. Seus resultados anteriores continuam disponíveis. Tente novamente em instantes.' } finally { loading.value = false }
}
</script>
