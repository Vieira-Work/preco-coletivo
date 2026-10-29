<template>
  <main class="wrap">
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-copy">
        <p class="eyebrow">Pequenas ações. Preços mais claros.</p>
        <h1 id="home-title">Sua nota vale<br>mais do que<br><em>você imagina.</em></h1>
        <p class="hero-description">Compartilhe os preços da sua compra e ajude a construir uma fonte de informação para todo mundo.</p>
        <div class="hero-actions"><a href="#contribuir" class="button button-primary" @click="focusContribution">Escanear nota <span aria-hidden="true">↗</span></a><NuxtLink to="/buscar" class="button button-secondary">Consultar preços</NuxtLink></div>
        <p class="privacy-note">Sem cadastro. Seu CPF não é armazenado.</p>
      </div>
      <div class="receipt-scene" role="img" aria-label="Ilustração de um cupom fiscal. Cada nota conta para construir o histórico coletivo de preços.">
        <span class="scene-label">DA SUA COMPRA PARA O COLETIVO</span><div class="scene-orbit"></div>
        <div class="receipt" aria-hidden="true"><div class="receipt-title">preço<br>coletivo</div><div class="receipt-caption">PEQUENAS CONTRIBUIÇÕES</div><div class="receipt-lines"><div v-for="n in 4" :key="n" class="receipt-line"></div></div><div class="receipt-total"><span>O QUE A GENTE SOMA</span><strong>+</strong></div><div class="receipt-barcode"></div><div class="receipt-bottom">Mais informação. Para todos.</div></div>
        <div class="scene-tag" aria-hidden="true">Cada<br>nota conta.<small>Inclusive a sua.</small></div>
      </div>
    </section>
    <section class="how" aria-labelledby="how-title"><h2 id="how-title">Bom para você.<br>Melhor com todos.</h2><div class="step"><span class="step-number">01</span><h3>Escaneie sua nota</h3><p>Use o QR code da nota fiscal de uma compra em São Paulo ou no Rio de Janeiro.</p></div><div class="step"><span class="step-number">02</span><h3>Compartilhe os preços</h3><p>Os produtos e valores entram na base. Seu CPF fica de fora.</p></div><div class="step"><span class="step-number">03</span><h3>Consulte quando precisar</h3><p>Encontre registros de preços e acompanhe o histórico de cada loja.</p></div></section>
    <section id="contribuir" class="contribute" aria-labelledby="contribution-title">
      <div><h2 id="contribution-title">Uma nota sua.<br>Uma ajuda para todos.</h2><p>Tem uma nota fiscal por aí? Aponte a câmera para o QR code e deixe o resto com a gente.</p><span class="availability">NFC-e de SP · RJ em validação</span></div>
      <div class="scanner-panel">
        <div v-show="scanner.isScanning.value" class="video-wrapper"><video ref="videoEl" playsinline muted aria-label="Câmera para leitura do QR code da nota" /></div>
        <button ref="scanButton" class="button button-primary" :disabled="loading || startingCamera" @click="scanner.isScanning.value ? stopScanner() : startScanner()">{{ startingCamera ? 'Abrindo câmera…' : scanner.isScanning.value ? 'Parar câmera' : 'Abrir câmera e escanear' }} <span aria-hidden="true">{{ scanner.isScanning.value ? '×' : '↗' }}</span></button>
        <p class="scanner-instruction">{{ scanner.isScanning.value ? 'Posicione o QR code da nota dentro da câmera.' : 'Permita o acesso à câmera quando o navegador pedir.' }}</p>
        <p v-if="scanner.cameraError.value" class="msg msg-error" role="alert">{{ scanner.cameraError.value }}</p>
        <div class="alternative">ou envie pelo link</div>
        <form @submit.prevent="submitUrl(pasteUrl)"><label for="qrInput">Cole o link do QR code da nota</label><div class="input-row"><input id="qrInput" v-model="pasteUrl" type="url" required placeholder="https://www.nfce.fazenda.sp.gov.br/…" :disabled="loading"><button class="button button-secondary" :disabled="!pasteUrl.trim() || loading">Enviar <span aria-hidden="true">→</span></button></div></form>
        <div v-if="loading" class="msg msg-info loading-indicator" role="status"><span class="spinner" aria-hidden="true"></span>Estamos lendo sua nota. Aguarde um instante.</div>
        <RevisaoNota v-if="revisao" :data="revisao.data" @compartilhar="onCompartilhar" />
        <div v-if="resultMessage" class="msg" :class="resultClass" :role="resultClass === 'msg-error' ? 'alert' : 'status'">{{ resultMessage }}</div>
      </div>
    </section>
  </main>
</template>
<script setup lang="ts">
import { ref, onUnmounted, nextTick } from 'vue'
import { useQrScanner } from '~/composables/useQrScanner'
import { useNotaIngest, type IngestResult } from '~/composables/useNotaIngest'
import { statusToMessage } from '#shared/notas/statusMessage'
import type { NotaApiResponse } from '#shared/notas/statusMessage'
const scanner = useQrScanner()
const { ingest } = useNotaIngest()
// Base da API: relativa no site; a URL hospedada quando rodando no app.
const apiBase = useRuntimeConfig().public.apiBase
const videoEl = ref<HTMLVideoElement | null>(null)
const scanButton = ref<HTMLButtonElement | null>(null)
const pasteUrl = ref('')
const loading = ref(false)
const startingCamera = ref(false)
const resultMessage = ref('')
const resultClass = ref('')
// Nota RJ já buscada, aguardando o usuário revisar e confirmar o envio.
const revisao = ref<Extract<IngestResult, { uf: 'RJ' }> | null>(null)
function focusContribution() { nextTick(() => scanButton.value?.focus({ preventScroll: true })) }
async function submitUrl(url: string) {
  const trimmed = url.trim()
  if (!trimmed || loading.value) return
  resultMessage.value = ''
  revisao.value = null
  loading.value = true
  stopScanner()
  try {
    const result = await ingest(trimmed)
    if (result.uf === 'RJ') {
      // Mostra a tela de revisão (Fluxo C); o envio só acontece em "Compartilhar".
      revisao.value = result
    } else {
      await enviar(trimmed) // SP: o servidor busca a nota
    }
  } catch (e) {
    resultMessage.value = mensagemErroIngest(e)
    resultClass.value = 'msg-error'
  } finally { loading.value = false }
}
async function enviar(qrUrl: string, html?: string, itensExcluidos?: number[]) {
  loading.value = true
  try {
    const res = await $fetch<NotaApiResponse>(`${apiBase}/api/notas`, { method: 'POST', body: { qrUrl, html, itensExcluidos } })
    resultMessage.value = statusToMessage(res)
    resultClass.value = res.status === 'criada' ? 'msg-success' : res.status === 'ja_existe' ? 'msg-info' : 'msg-error'
    if (res.status !== 'rejeitada') { pasteUrl.value = ''; revisao.value = null }
  } catch {
    resultMessage.value = 'Não foi possível enviar a nota. Confira o link e tente novamente.'
    resultClass.value = 'msg-error'
  } finally { loading.value = false }
}
function onCompartilhar(itensExcluidos: number[]) {
  if (revisao.value) enviar(revisao.value.qrUrl, revisao.value.html, itensExcluidos)
}
function mensagemErroIngest(e: unknown): string {
  const code = (e as { code?: string })?.code
  if (code === 'SEFAZ_BLOCKED') return 'A Sefaz bloqueou a consulta no app. Tente novamente.'
  if (code === 'TIMEOUT') return 'A consulta demorou demais. Tente de novo.'
  return 'Não foi possível ler a nota. Confira o link e tente novamente.'
}
async function startScanner() {
  if (!videoEl.value || startingCamera.value) return
  resultMessage.value = ''
  startingCamera.value = true
  try { await scanner.start(videoEl.value, submitUrl) } finally { startingCamera.value = false }
}
function stopScanner() { scanner.stop() }
onUnmounted(stopScanner)
</script>
