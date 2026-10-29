<template>
  <section class="revisao" aria-labelledby="revisao-title">
    <h2 id="revisao-title">Confira antes de compartilhar</h2>

    <div class="loja">
      <strong>{{ data.estabelecimento.razaoSocial }}</strong>
      <span>{{ data.estabelecimento.endereco }}</span>
      <span>{{ data.estabelecimento.municipio }} · {{ data.estabelecimento.uf }}</span>
    </div>

    <ul class="itens">
      <li v-for="(item, i) in data.itens" :key="i" :class="{ off: !selecionado[i] }">
        <label>
          <input v-model="selecionado[i]" type="checkbox">
          <span class="desc">{{ item.descricao }}</span>
          <span class="valor">{{ formatBRL(item.valorUnitario) }}</span>
        </label>
      </li>
    </ul>

    <p class="privacidade">🔒 Seu CPF não é capturado. Só preço e loja (dado público).</p>

    <button
      class="button button-primary"
      :disabled="nenhumSelecionado"
      @click="compartilhar"
    >
      Compartilhar preços <span aria-hidden="true">→</span>
    </button>
  </section>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { NfceData } from '../../shared/nfce/parse'

const props = defineProps<{ data: NfceData }>()
const emit = defineEmits<{ compartilhar: [itensExcluidos: number[]] }>()

// Todos marcados por padrão; o usuário desmarca o que não quer compartilhar.
const selecionado = ref<boolean[]>(props.data.itens.map(() => true))

const nenhumSelecionado = computed(() => selecionado.value.every((s) => !s))

function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function compartilhar() {
  const itensExcluidos = selecionado.value
    .map((marcado, i) => (marcado ? -1 : i))
    .filter((i) => i >= 0)
  emit('compartilhar', itensExcluidos)
}
</script>

<style scoped>
.revisao { display: flex; flex-direction: column; gap: 14px; }
.loja { display: flex; flex-direction: column; gap: 2px; font-size: 0.9rem; }
.itens { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.itens li.off { opacity: 0.45; }
.itens label { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.itens .desc { flex: 1; }
.itens .valor { font-variant-numeric: tabular-nums; }
.privacidade { font-size: 0.85rem; opacity: 0.8; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
