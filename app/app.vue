<template>
  <div class="app-shell" :class="{ 'is-native': isNative }">
    <a class="skip-link" href="#main-content">Pular para o conteúdo</a>
    <header class="site-header wrap">
      <NuxtLink to="/" class="brand" aria-label="Preço Coletivo, início"><span class="brand-symbol" aria-hidden="true">✳</span><span>preço<br>coletivo</span></NuxtLink>
      <span v-if="isNative" class="native-header-note">Feito de gente.</span>
      <nav v-else aria-label="Navegação principal"><NuxtLink to="/buscar" :aria-current="route.path === '/buscar' ? 'page' : undefined" :class="{ active: route.path === '/buscar' }">Consultar preços <span aria-hidden="true">↗</span></NuxtLink><NuxtLink to="/#aplicativo" class="header-app-link">O aplicativo</NuxtLink></nav>
    </header>
    <NuxtPage />
    <nav v-if="isNative" class="app-tabbar" aria-label="Navegação principal"><NuxtLink to="/" :aria-current="route.path === '/' ? 'page' : undefined"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M8 8h8v8H8z"/></svg>Contribuir</NuxtLink><NuxtLink to="/buscar" :aria-current="route.path === '/buscar' ? 'page' : undefined"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>Consultar</NuxtLink></nav>
    <footer v-else class="site-footer wrap"><NuxtLink to="/" class="footer-name">Preço Coletivo<span aria-hidden="true"> ✳</span></NuxtLink><p>Informação de todos. Para todo mundo.</p><span>Feito de pequenas contribuições.</span></footer>
  </div>
</template>
<script setup lang="ts">
const route = useRoute()
const isNative = useNativeApp()
// No app, trava o zoom (duplo-toque/pinça) pra sentir nativo; no site mantém o
// zoom por acessibilidade.
const viewport = isNative
  ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
  : 'width=device-width, initial-scale=1, viewport-fit=cover'
useHead({ htmlAttrs: { lang: 'pt-BR' }, title: 'Preço Coletivo | Cada nota conta', meta: [{ name: 'description', content: 'Consulte preços de compras reais de São Paulo e do Rio de Janeiro. Pelo aplicativo, compartilhe sua nota fiscal e contribua com o histórico coletivo.' }, { name: 'theme-color', content: '#f7f6ef' }, { name: 'viewport', content: viewport }] })
</script>
<style src="~/assets/css/main.css"></style>

<style src="~/assets/css/redesign.css"></style>
