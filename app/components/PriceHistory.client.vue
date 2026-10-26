<template>
  <div>
    <div class="chart-heading"><h4>Evolução do preço</h4><span v-if="change !== null" class="change-label">{{ change > 0 ? '+' : '' }}{{ change.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }}% no período</span></div>
    <div v-if="points.length" class="price-chart"><canvas ref="canvas" role="img" :aria-label="description">{{ description }}</canvas></div>
    <p class="chart-note">{{ points.length === 1 ? 'Uma compra registrada. Novas notas vão revelar a evolução do preço.' : 'Cada ponto é uma compra registrada nesta loja. Consulte os valores na tabela abaixo.' }}</p>
  </div>
</template>
<script setup lang="ts">
import { Chart, LineController, LineElement, PointElement, LinearScale, Tooltip, Filler } from 'chart.js'
import { chronological, priceChange, type HistoricoPoint } from '#shared/buscar/exploration'
import { formatBRL, formatDate } from '#shared/buscar/format'
Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip, Filler)
const props = defineProps<{ history: HistoricoPoint[]; product: string }>()
const points = computed(() => chronological(props.history))
const change = computed(() => priceChange(props.history))
const description = computed(() => `Histórico de ${props.product}: ${points.value.length} registros. ${points.value.map(p => `${formatDate(p.data)}: ${formatBRL(p.valorUnitario)}`).join('; ')}.`)
const canvas = ref<HTMLCanvasElement | null>(null)
let chart: Chart | undefined
function draw() {
  if (!canvas.value) return
  chart?.destroy()
  chart = new Chart(canvas.value, {
    type: 'line',
    data: { datasets: [{ data: points.value.map(p => ({ x: Date.parse(p.data), y: p.valorUnitario })), borderColor: '#245c40', backgroundColor: '#245c4010', fill: true, tension: 0, pointRadius: 4, pointHoverRadius: 7, pointBackgroundColor: '#245c40', pointBorderColor: '#fff', pointBorderWidth: 2, borderWidth: 2 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: { tooltip: { callbacks: { title: items => items[0] ? formatDate(new Date(items[0].parsed.x!).toISOString()) : '', label: item => formatBRL(item.parsed.y!) } } },
      scales: {
        x: { type: 'linear', min: points.value.length ? Date.parse(points.value[0]!.data) - (points.value.length === 1 ? 86400000 : 0) : undefined, max: points.value.length ? Date.parse(points.value.at(-1)!.data) + (points.value.length === 1 ? 86400000 : 0) : undefined, grid: { display: false }, ticks: { maxTicksLimit: 3, color: '#5c6b61', callback: value => new Date(Number(value)).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo' }) } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: '#e8ede3' }, ticks: { maxTicksLimit: 4, color: '#5c6b61', callback: value => formatBRL(Number(value)) } },
      },
    },
  })
}
onMounted(async () => { await nextTick(); draw() })
watch(() => props.history, draw, { deep: true })
onBeforeUnmount(() => chart?.destroy())
</script>
