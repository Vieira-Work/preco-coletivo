<template>
  <div class="app-shell">
    <header class="site-header wrap">
      <NuxtLink to="/" class="brand" aria-label="Preço Coletivo, início"><span class="brand-mark" aria-hidden="true">pc<span>•</span></span><span>preço<br>coletivo</span></NuxtLink>
      <nav aria-label="Navegação principal">
        <NuxtLink to="/" :class="{ active: route.path === '/' }">Escanear nota</NuxtLink>
        <NuxtLink to="/buscar" :class="{ active: route.path === '/buscar' }">Consultar preços <span aria-hidden="true">↗</span></NuxtLink>
      </nav>
    </header>
    <NuxtPage />
    <footer class="site-footer wrap"><NuxtLink to="/" class="footer-name">Preço Coletivo</NuxtLink><p>Informação de todos. Para todo mundo.</p><span>Feito de pequenas contribuições.</span></footer>
  </div>
</template>
<script setup lang="ts">
const route = useRoute()
useHead({ htmlAttrs: { lang: 'pt-BR' }, title: 'Preço Coletivo | Cada nota conta', meta: [{ name: 'description', content: 'Contribua com notas fiscais de São Paulo e do Rio de Janeiro e consulte o histórico de preços. Sem cadastro, com o CPF preservado.' }] })
</script>
<style src="~/assets/css/main.css"></style>
