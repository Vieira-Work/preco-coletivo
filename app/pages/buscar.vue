<template>
  <main class="page">
    <h1>Consultar preços</h1>
    <p class="subtitle">
      Pesquise um produto e veja o histórico de preços por estabelecimento.
    </p>

    <!-- Search field -->
    <section class="search-section">
      <div class="search-row">
        <input
          id="searchInput"
          v-model="query"
          type="search"
          placeholder="Ex.: leite, arroz, parmalat…"
          class="search-input"
          :disabled="loading"
          @keydown.enter="search"
        />
        <button
          class="btn btn-primary"
          :disabled="!query.trim() || loading"
          @click="search"
        >
          Buscar
        </button>
      </div>
    </section>

    <!-- Loading indicator -->
    <p v-if="loading" class="msg msg-info">Buscando…</p>

    <!-- Error state -->
    <p v-if="error" class="msg msg-error" role="alert">
      {{ error }}
    </p>

    <!-- Not searched yet -->
    <p v-if="!searched && !loading" class="msg-hint">
      Digite o nome de um produto para ver o histórico de preços.
    </p>

    <!-- No results -->
    <p v-else-if="searched && !loading && results.length === 0" class="msg msg-info">
      Nenhum resultado encontrado para "<strong>{{ lastQuery }}</strong>".
    </p>

    <!-- Results -->
    <section v-else-if="results.length > 0" class="results-section">
      <p class="results-count">
        {{ results.length }} resultado{{ results.length !== 1 ? 's' : '' }} encontrado{{ results.length !== 1 ? 's' : '' }}
      </p>

      <div v-for="(item, idx) in results" :key="idx" class="card">
        <h2 class="card-descricao">{{ item.descricao }}</h2>
        <p class="card-estabelecimento">
          {{ item.estabelecimentoRazaoSocial }}
          <span class="card-municipio">— {{ item.municipio }}</span>
        </p>

        <table class="historico-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Preço</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(ponto, i) in item.historico" :key="i">
              <td>{{ formatDate(ponto.data) }}</td>
              <td class="preco-valor">{{ formatBRL(ponto.valorUnitario) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="disclaimer">
        Histórico de preço por estabelecimento. A comparação entre mercados diferentes chega em breve.
      </p>
    </section>

    <!-- Back link -->
    <nav class="nav-link">
      <NuxtLink to="/">← Escanear nota</NuxtLink>
    </nav>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { formatBRL, formatDate } from '../../shared/buscar/format.js'

interface HistoricoPoint {
  data: string
  valorUnitario: number
}

interface PrecoResultado {
  descricao: string
  estabelecimentoRazaoSocial: string
  municipio: string
  historico: HistoricoPoint[]
}

const query = ref('')
const lastQuery = ref('')
const loading = ref(false)
const searched = ref(false)
const error = ref('')
const results = ref<PrecoResultado[]>([])

async function search() {
  const term = query.value.trim()
  if (!term || loading.value) return

  error.value = ''
  loading.value = true
  searched.value = false
  results.value = []

  try {
    const data = await $fetch<PrecoResultado[]>('/api/precos', {
      query: { q: term },
    })
    results.value = data
    lastQuery.value = term
    searched.value = true
  } catch {
    error.value = 'Erro ao buscar preços. Tente novamente.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page {
  max-width: 480px;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
  font-family: system-ui, sans-serif;
}

h1 {
  font-size: 1.6rem;
  margin-bottom: 0.25rem;
}

.subtitle {
  color: #555;
  margin-bottom: 1.5rem;
  font-size: 0.95rem;
}

/* Search */
.search-section {
  margin-bottom: 1rem;
}
.search-row {
  display: flex;
  gap: 0.5rem;
}
.search-input {
  flex: 1;
  padding: 0.6rem 0.75rem;
  border: 1px solid #ccc;
  border-radius: 6px;
  font-size: 0.95rem;
  min-width: 0;
}
.search-input:focus {
  outline: 2px solid #1a73e8;
  outline-offset: 1px;
}

/* Buttons */
.btn {
  display: inline-block;
  padding: 0.65rem 1.25rem;
  border: none;
  border-radius: 6px;
  font-size: 1rem;
  cursor: pointer;
  transition: opacity 0.15s;
  white-space: nowrap;
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn-primary {
  background: #1a73e8;
  color: #fff;
}
.btn-primary:hover:not(:disabled) {
  opacity: 0.88;
}

/* Messages */
.msg {
  margin-top: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  font-size: 0.95rem;
}
.msg-info {
  background: #e8f0fe;
  color: #174ea6;
}
.msg-error {
  background: #fce8e6;
  color: #b31412;
}
.msg-hint {
  margin-top: 1.5rem;
  color: #666;
  font-size: 0.9rem;
  text-align: center;
}

/* Results */
.results-section {
  margin-top: 1rem;
}
.results-count {
  font-size: 0.85rem;
  color: #555;
  margin-bottom: 0.75rem;
}

/* Card */
.card {
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  padding: 1rem;
  margin-bottom: 1rem;
  background: #fff;
}
.card-descricao {
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 0.35rem;
  color: #111;
  text-transform: uppercase;
  letter-spacing: 0.01em;
}
.card-estabelecimento {
  font-size: 0.88rem;
  color: #444;
  margin: 0 0 0.75rem;
}
.card-municipio {
  color: #777;
}

/* Price history table */
.historico-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}
.historico-table th {
  text-align: left;
  padding: 0.3rem 0.5rem 0.3rem 0;
  border-bottom: 1px solid #e0e0e0;
  color: #555;
  font-weight: 500;
}
.historico-table td {
  padding: 0.35rem 0.5rem 0.35rem 0;
  border-bottom: 1px solid #f0f0f0;
  color: #333;
}
.historico-table tr:last-child td {
  border-bottom: none;
}
.preco-valor {
  font-weight: 600;
  color: #1e6e38;
}

/* Disclaimer */
.disclaimer {
  font-size: 0.82rem;
  color: #888;
  margin-top: 0.5rem;
  padding: 0.6rem 0.75rem;
  background: #f8f9fa;
  border-radius: 6px;
  border-left: 3px solid #ccc;
}

/* Nav */
.nav-link {
  margin-top: 2rem;
  font-size: 0.95rem;
}
.nav-link a {
  color: #1a73e8;
  text-decoration: none;
}
.nav-link a:hover {
  text-decoration: underline;
}
</style>
