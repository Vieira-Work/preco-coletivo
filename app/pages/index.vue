<template>
  <main id="main-content" class="wrap" :class="{ 'native-home': isNative }">
    <template v-if="isNative">
      <section class="app-welcome"><p class="eyebrow">SP e RJ · feito em comunidade</p><h1>Cada nota<br>conta<span>.</span></h1><p>Compartilhe sua compra.<br>Ajude todo mundo a escolher melhor.</p></section>
      <section class="app-contribution" aria-labelledby="scan-title"><ReceiptArtwork /><div><p class="eyebrow">Uma pequena contribuição</p><h2 id="scan-title">Escaneie o QR code<br>da nota fiscal.</h2><p>Procure o código quadrado impresso na nota.<br>Não precisa fotografar a nota inteira.</p></div></section>
      <ContributionScanner />
      <NuxtLink class="consult-shortcut" to="/buscar"><span><small>Antes da próxima compra</small><strong>Consultar preços</strong></span><span aria-hidden="true">↗</span></NuxtLink>
      <p class="trust-line">Sem cadastro. Seu CPF fica de fora.</p>
    </template>
    <template v-else>
      <section class="web-hero" aria-labelledby="home-title">
        <div><p class="eyebrow"><span class="status-dot"></span> Informação de todos. Para todo mundo.</p><h1 id="home-title">Uma compra sua.<br>Uma escolha melhor<br><em>para todo mundo.</em></h1><p class="web-description">Quanto custou na última compra? Consulte preços compartilhados pela comunidade e acompanhe o histórico na sua região.</p><NuxtLink class="button button-primary" to="/buscar">Consultar preços <span aria-hidden="true">↗</span></NuxtLink><a href="#aplicativo" class="quiet-link">Conheça o aplicativo <span aria-hidden="true">↓</span></a><p class="privacy-note">Consulta livre. Sem conta, sem cadastro.</p></div>
        <div class="web-art"><span class="art-caption">DA NOTA FISCAL PARA O COLETIVO</span><ReceiptArtwork /><span class="art-footnote">Pequenos gestos.<br><strong>Mais informação.</strong></span></div>
      </section>
      <section class="community-strip"><p>O que você paga<br><strong>ajuda alguém a escolher.</strong></p><span>Compras reais</span><span>Histórico por loja</span><span>CPF preservado</span></section>
      <section id="aplicativo" class="app-presentation"><div><p class="eyebrow">No celular, cada nota conta</p><h2>Comprou?<br>Compartilhou.</h2><p>Use o app para escanear o QR code da sua nota fiscal de São Paulo ou do Rio de Janeiro. Você confere os produtos, escolhe o que compartilhar e contribui com os preços.</p><span class="release-note">Aplicativo para iOS e Android em preparação.</span><NuxtLink to="/buscar" class="quiet-link">Enquanto isso, consulte os preços ↗</NuxtLink></div><ol class="contribution-steps"><li><span>01</span><div><h3>Aponte para o QR code</h3><p>A câmera lê o código da sua nota fiscal.</p></div></li><li><span>02</span><div><h3>Confira o que vai compartilhar</h3><p>Escolha os produtos. Seu CPF fica de fora.</p></div></li><li><span>03</span><div><h3>Ajude a próxima compra</h3><p>Os preços passam a fazer parte do histórico coletivo.</p></div></li></ol></section>
    </template>
  </main>
</template>
<script setup lang="ts">
const isNative = useNativeApp()
</script>
