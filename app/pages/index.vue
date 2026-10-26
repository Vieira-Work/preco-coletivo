<template>
  <main class="page">
    <h1>Preço Coletivo</h1>
    <p class="subtitle">
      Escaneie o QR code de uma NFC-e para contribuir com o banco de preços.
    </p>

    <!-- Camera scanner section -->
    <section class="scanner-section">
      <button
        v-if="!scanner.isScanning.value"
        class="btn btn-primary"
        @click="startScanner"
      >
        Escanear nota
      </button>

      <button
        v-else
        class="btn btn-secondary"
        @click="stopScanner"
      >
        Parar câmera
      </button>

      <!-- Camera viewport — hidden when not scanning -->
      <div v-show="scanner.isScanning.value" class="video-wrapper">
        <video ref="videoEl" class="video-preview" />
      </div>

      <p v-if="scanner.cameraError.value" class="msg msg-error" role="alert">
        {{ scanner.cameraError.value }}
      </p>
    </section>

    <!-- Text-paste fallback -->
    <section class="paste-section">
      <label for="qrInput" class="paste-label">
        Ou cole a URL do QR code aqui:
      </label>
      <div class="paste-row">
        <input
          id="qrInput"
          v-model="pasteUrl"
          type="url"
          placeholder="https://www.nfce.fazenda.sp.gov.br/..."
          class="paste-input"
          :disabled="loading"
          @keydown.enter="submitUrl(pasteUrl)"
        />
        <button
          class="btn btn-primary"
          :disabled="!pasteUrl.trim() || loading"
          @click="submitUrl(pasteUrl)"
        >
          Enviar
        </button>
      </div>
    </section>

    <!-- Result message -->
    <div
      v-if="resultMessage"
      class="msg"
      :class="resultClass"
      role="status"
    >
      {{ resultMessage }}
    </div>

    <p v-if="loading" class="msg msg-info">Processando…</p>

    <!-- Link to search page (Task 8) -->
    <nav class="nav-link">
      <NuxtLink to="/buscar">Consultar preços →</NuxtLink>
    </nav>
  </main>
</template>

<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { useQrScanner } from '~/composables/useQrScanner'
import { statusToMessage } from '../../shared/notas/statusMessage'
import type { NotaApiResponse } from '../../shared/notas/statusMessage'

const scanner = useQrScanner()

const videoEl = ref<HTMLVideoElement | null>(null)
const pasteUrl = ref('')
const loading = ref(false)
const resultMessage = ref('')
const resultClass = ref('')

async function submitUrl(url: string) {
  const trimmed = url.trim()
  if (!trimmed || loading.value) return

  resultMessage.value = ''
  loading.value = true

  try {
    const res = await $fetch<NotaApiResponse>('/api/notas', {
      method: 'POST',
      body: { qrUrl: trimmed },
    })

    resultMessage.value = statusToMessage(res)
    resultClass.value =
      res.status === 'criada'
        ? 'msg-success'
        : res.status === 'ja_existe'
          ? 'msg-info'
          : 'msg-error'
  } catch {
    resultMessage.value = 'Erro ao enviar. Verifique a URL e tente novamente.'
    resultClass.value = 'msg-error'
  } finally {
    loading.value = false
    pasteUrl.value = ''
    // Stop camera if it decoded the URL
    if (scanner.isScanning.value) stopScanner()
  }
}

function startScanner() {
  resultMessage.value = ''
  if (!videoEl.value) return
  scanner.start(videoEl.value, (decodedUrl) => {
    submitUrl(decodedUrl)
  })
}

function stopScanner() {
  scanner.stop()
}

onUnmounted(() => {
  scanner.stop()
})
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

/* Buttons */
.btn {
  display: inline-block;
  padding: 0.65rem 1.25rem;
  border: none;
  border-radius: 6px;
  font-size: 1rem;
  cursor: pointer;
  transition: opacity 0.15s;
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
.btn-secondary {
  background: #e0e0e0;
  color: #333;
}

/* Camera */
.scanner-section {
  margin-bottom: 1.5rem;
}
.video-wrapper {
  margin-top: 1rem;
  border-radius: 8px;
  overflow: hidden;
  background: #000;
}
.video-preview {
  width: 100%;
  display: block;
}

/* Paste fallback */
.paste-section {
  margin-bottom: 1rem;
}
.paste-label {
  display: block;
  font-size: 0.9rem;
  color: #444;
  margin-bottom: 0.4rem;
}
.paste-row {
  display: flex;
  gap: 0.5rem;
}
.paste-input {
  flex: 1;
  padding: 0.6rem 0.75rem;
  border: 1px solid #ccc;
  border-radius: 6px;
  font-size: 0.95rem;
  min-width: 0;
}
.paste-input:focus {
  outline: 2px solid #1a73e8;
  outline-offset: 1px;
}

/* Result messages */
.msg {
  margin-top: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  font-size: 0.95rem;
}
.msg-success {
  background: #e6f4ea;
  color: #1e6e38;
}
.msg-info {
  background: #e8f0fe;
  color: #174ea6;
}
.msg-error {
  background: #fce8e6;
  color: #b31412;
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
