<template>
      <div class="scanner-panel">
        <div v-show="scanner.isScanning.value" class="video-wrapper"><video ref="videoEl" playsinline muted aria-label="Câmera para leitura do QR code da nota" /></div>
        <button ref="scanButton" class="button button-primary" :disabled="loading || startingCamera" @click="scanner.isScanning.value ? stopScanner() : startScanner()">{{ startingCamera ? 'Abrindo câmera…' : scanner.isScanning.value ? 'Parar câmera' : 'Escanear QR code da nota' }} <span aria-hidden="true">{{ scanner.isScanning.value ? '×' : '↗' }}</span></button>
        <p class="scanner-instruction">{{ scanner.isScanning.value ? 'Aponte para o QR code (código quadrado) da nota. A leitura é automática.' : 'A câmera lê o QR code. Não é uma foto da nota.' }}</p>
        <p v-if="scanner.cameraError.value" class="msg msg-error" role="alert">{{ scanner.cameraError.value }}</p>
        <div class="alternative">Prefere usar o link?</div>
        <form @submit.prevent="submitUrl(pasteUrl)"><label for="qrInput">Cole o link do QR code da nota</label><div class="input-row"><input id="qrInput" v-model="pasteUrl" type="url" required placeholder="https://www.nfce.fazenda.sp.gov.br/…" :disabled="loading"><button class="button button-secondary" :disabled="!pasteUrl.trim() || loading">Enviar <span aria-hidden="true">→</span></button></div></form>
        <div v-if="loading" class="msg msg-info loading-indicator" role="status"><span class="spinner" aria-hidden="true"></span>Estamos lendo sua nota. Aguarde um instante.</div>
        <RevisaoNota v-if="revisao" :data="revisao.data" @compartilhar="onCompartilhar" />
        <div v-if="resultMessage" class="msg" :class="resultClass" :role="resultClass === 'msg-error' ? 'alert' : 'status'">{{ resultMessage }}</div>
      </div>
</template>
<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { useQrScanner } from '~/composables/useQrScanner'
import { useNotaIngest, type IngestResult } from '~/composables/useNotaIngest'
import { statusToMessage } from '#shared/notas/statusMessage'
import type { NotaApiResponse } from '#shared/notas/statusMessage'
const isNative = useNativeApp()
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
// Nota já buscada pela WebView, aguardando o usuário revisar e confirmar o envio.
const revisao = ref<IngestResult | null>(null)

async function submitUrl(url: string) {
  const trimmed = url.trim()
  if (!trimmed || loading.value) return
  resultMessage.value = ''
  revisao.value = null
  loading.value = true
  stopScanner()
  try {
    const result = await ingest(trimmed)
    // Mostra a tela de revisão (Fluxo C) para todo estado; o envio só acontece
    // em "Compartilhar".
    revisao.value = result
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
  try {
    // No app nativo (Android/iOS), dispara o prompt de permissão de câmera do SO
    // antes do getUserMedia da WebView. No site, o próprio navegador pede.
    if (isNative) {
      try { const { Camera } = await import('@capacitor/camera'); await Camera.requestPermissions({ permissions: ['camera'] }) } catch { /* segue; o scanner reporta erro se faltar */ }
    }
    await scanner.start(videoEl.value, submitUrl)
  } finally { startingCamera.value = false }
}
function stopScanner() { scanner.stop() }
onUnmounted(stopScanner)
defineExpose({ openCamera: startScanner })
</script>
