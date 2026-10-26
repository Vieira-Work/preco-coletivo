/**
 * useQrScanner
 *
 * Opens the device camera via getUserMedia and decodes QR codes using the
 * `qr-scanner` library. Emits decoded URL strings via the `onDecoded` callback.
 *
 * Guards:
 * - No camera API (non-HTTPS / old browser) → sets cameraError
 * - Permission denied → sets cameraError
 * - Already scanning → start() is a no-op
 */

import { ref } from 'vue'

// qr-scanner is a browser-only library; import lazily to avoid SSR issues.
type QrScannerLib = typeof import('qr-scanner').default

export function useQrScanner() {
  const isScanning = ref(false)
  const cameraError = ref<string | null>(null)

  let scannerInstance: InstanceType<QrScannerLib> | null = null
  let videoElement: HTMLVideoElement | null = null

  async function start(
    video: HTMLVideoElement,
    onDecoded: (url: string) => void,
  ): Promise<void> {
    if (isScanning.value) return

    cameraError.value = null

    // Check basic camera API availability
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      cameraError.value =
        'Câmera não disponível neste dispositivo ou navegador.'
      return
    }

    try {
      // Lazy-import so the module is never loaded on the server
      const QrScanner = (await import('qr-scanner')).default

      // Verify the device actually has a camera before creating the scanner
      const hasCamera = await QrScanner.hasCamera()
      if (!hasCamera) {
        cameraError.value = 'Nenhuma câmera encontrada neste dispositivo.'
        return
      }

      videoElement = video

      scannerInstance = new QrScanner(
        video,
        (result) => {
          onDecoded(result.data)
        },
        {
          preferredCamera: 'environment', // use back camera on mobile
          highlightScanRegion: true,
          highlightCodeOutline: true,
        },
      )

      await scannerInstance.start()
      isScanning.value = true
    } catch (err: unknown) {
      if (
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
      ) {
        cameraError.value =
          'Permissão de câmera negada. Permita o acesso à câmera nas configurações do navegador.'
      } else if (
        err instanceof DOMException &&
        err.name === 'NotFoundError'
      ) {
        cameraError.value = 'Nenhuma câmera encontrada neste dispositivo.'
      } else {
        cameraError.value =
          'Não foi possível iniciar a câmera. Tente usar o campo de texto abaixo.'
      }
    }
  }

  function stop(): void {
    if (scannerInstance) {
      scannerInstance.stop()
      scannerInstance.destroy()
      scannerInstance = null
    }
    isScanning.value = false
    videoElement = null
  }

  return {
    isScanning,
    cameraError,
    start,
    stop,
  }
}
