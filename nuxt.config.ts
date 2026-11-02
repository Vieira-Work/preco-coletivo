// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  devtools: { enabled: true },
  // Para empacotar no Capacitor geramos uma SPA (NUXT_APP_BUILD=true, via
  // `npm run generate:app`). No site normal, SSR segue ligado.
  ssr: process.env.NUXT_APP_BUILD !== 'true',
  runtimeConfig: {
    public: {
      // Base das chamadas à API. Vazio = caminho relativo (site/dev). No app,
      // aponta para a API hospedada (NUXT_PUBLIC_API_BASE); no simulador iOS,
      // http://localhost:3000 alcança o `npm run dev` do Mac.
      apiBase: '',
      appBuild: process.env.NUXT_APP_BUILD === 'true',
    },
  },
})
