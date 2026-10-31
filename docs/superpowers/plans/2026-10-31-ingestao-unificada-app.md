# Ingestão unificada de NFC-e (app-only) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unificar a ingestão de nota num fluxo só (WebView busca o HTML → cliente parseia pra revisão → servidor re-parseia e grava), removendo o fetch server-side da SEFAZ.

**Architecture:** Hoje RJ usa a WebView nativa (`RjIngest`) e SP é buscado no servidor (`fetchNfceHtml`). Como a ingestão passa a ser só pelo app, todo estado passa a ser buscado pela WebView; o cliente sempre manda `html`, e o servidor nunca mais faz GET na SEFAZ — ele só re-parseia o `html` recebido e valida chave/UF (fonte da verdade).

**Tech Stack:** Nuxt 3 (Vue 3, SPA) + Capacitor (plugin nativo iOS/Swift `RjIngest`) + Vitest. Parser compartilhado `parseNfcePage` em `#shared/nfce/parse`.

**Spec:** `docs/superpowers/specs/2026-10-31-ingestao-unificada-app-design.md`

## Global Constraints

- **Trust model (preservar):** o servidor re-parseia o `html` recebido com `parseNfcePage` e valida `data.chaveAcesso === chave` + UF. O parse no cliente serve **só** pra montar a `RevisaoNota`; o cliente nunca é fonte de verdade.
- **Parser único:** usar sempre `parseNfcePage` de `#shared/nfce/parse` (cliente e servidor).
- **Não renomear `RjIngest`** (o `jsName` casa com o lado Swift) — só generalizar comentários.
- **Reaproveitar** `index.vue::mensagemErroIngest` (`SEFAZ_BLOCKED` / `TIMEOUT`) para todos os estados.
- **Comandos:** testes com `npm test` (`vitest run`).

## Review Focus

- POST `/api/notas` sem `html` (cliente desatualizado / request malformado): deve retornar `rejeitada` com motivo claro, **sem** tentar buscar na SEFAZ. → Task 3.
- `html` recebido é a página de bloqueio da SEFAZ (`"bloqueia acessos"`): servidor ainda rejeita (defesa em profundidade). → Task 3.
- SP pela WebView: a heurística do Swift (`innerText` contém `"Chave de acesso"` **e** `"CNPJ"`, case-sensitive) pode não bater na página de SP → `TIMEOUT` silencioso. → Task 4 (manual no simulador).
- SP: o `outerHTML` pós-JS da WebView pode não casar com os seletores de `parseNfcePage`. → Task 4 (manual no simulador).
- Plugin nativo ausente (site aberto num navegador comum): `ingest` lança e o envio mostra erro cru. **Comportamento aceito** por agora, sem fallback — documentado, sem teste.

---

### Task 1: Unificar `useNotaIngest` num fluxo só

**Files:**
- Modify: `app/composables/useNotaIngest.ts`
- Test: `app/composables/useNotaIngest.test.ts`

**Interfaces:**
- Produces: `type IngestResult = { uf: 'SP' | 'RJ'; qrUrl: string; html: string; data: NfceData }` e `ingest(qrUrl: string): Promise<IngestResult>`. Deixa de ser união discriminada; vira formato único. `uf` segue derivada da chave (`ufFromChave`), só pra exibição.

- [ ] **Step 1: Reescrever o teste do SP para o novo fluxo**

Em `useNotaIngest.test.ts`, trocar o caso `'SP: não chama o plugin, devolve só o qrUrl'` por um que espelha o do RJ (o mock `RjIngest.fetchNota` já existe no topo do arquivo):

```ts
it('SP: busca via plugin e devolve data parseada', async () => {
  vi.mocked(RjIngest.fetchNota).mockResolvedValue({ html: spHtml })
  const r = await ingest(spQrUrl)
  expect(r).toMatchObject({
    uf: 'SP', qrUrl: spQrUrl, html: spHtml,
    data: { estabelecimento: { uf: 'SP' } },
  })
  expect(RjIngest.fetchNota).toHaveBeenCalledWith({ qrUrl: spQrUrl })
})
```

Manter o caso `'RJ: busca via plugin...'` e o de erro de parse como estão.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- useNotaIngest`
Expected: FAIL (o código ainda retorna `{ uf: 'SP', qrUrl }` sem chamar o plugin).

- [ ] **Step 3: Unificar `ingest` em `app/composables/useNotaIngest.ts`**

Remover o early-return `if (uf === 'SP') return { uf: 'SP', qrUrl }`. Sempre: `const { html } = await RjIngest.fetchNota({ qrUrl })`, `const data = parseNfcePage(html)`, `return { uf, qrUrl, html, data }`. Atualizar `IngestResult` para o formato único e o docstring (remover "SP segue server-side").

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- useNotaIngest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/composables/useNotaIngest.ts app/composables/useNotaIngest.test.ts
git commit -m "refactor: useNotaIngest busca todo estado via WebView"
```

---

### Task 2: `index.vue` — todo estado passa pela `RevisaoNota`

**Files:**
- Modify: `app/pages/index.vue`

**Interfaces:**
- Consumes: `IngestResult` da Task 1 (formato único).

> Sem teste unitário (página Vue). A verificação funcional é a Task 4 (simulador); aqui o gate é não quebrar a suíte e o fluxo de código estar unificado.

- [ ] **Step 1: Unificar `submitUrl`**

Em `submitUrl`, remover o galho `if (result.uf === 'RJ') { revisao.value = result } else { await enviar(trimmed) }` e deixar, para todo estado: `revisao.value = result`. O `onCompartilhar` já chama `enviar(revisao.value.qrUrl, revisao.value.html, itensExcluidos)` — mantém.

- [ ] **Step 2: Ajustar o tipo do ref e comentários**

Trocar `const revisao = ref<Extract<IngestResult, { uf: 'RJ' }> | null>(null)` por `const revisao = ref<IngestResult | null>(null)`. Generalizar o comentário "Nota RJ já buscada..." para valer pra qualquer estado. Atualizar a cópia de disponibilidade `NFC-e de SP · RJ pelo app iOS` para algo neutro (ex.: `NFC-e de SP e RJ · pelo app`).

- [ ] **Step 3: Rodar a suíte inteira pra garantir que nada quebrou**

Run: `npm test`
Expected: PASS (nenhum teste cobre a página diretamente; garante que os tipos/imports consumidos seguem válidos).

- [ ] **Step 4: Commit**

```bash
git add app/pages/index.vue
git commit -m "feat: SP tambem passa pela tela de revisao antes de enviar"
```

---

### Task 3: Servidor — exigir `html`, remover o fetch da SEFAZ

**Files:**
- Modify: `server/api/notas.post.ts`
- Modify: `server/nfce/repository.ts`
- Delete: `server/nfce/fetch.test.ts`
- Modify: `server/api/notas-html.test.ts`, `server/api/notas.test.ts`, `server/api/notas-rj.test.ts`

**Interfaces:**
- `handlePostNota(body, client)` mantém a assinatura; passa a tratar `html` como obrigatório.

- [ ] **Step 1: Atualizar os testes para o modelo "html sempre presente"**

- `notas-html.test.ts`: tirar `fetchNfceHtml` do `vi.mock` e dos imports. No caso "usa o html fornecido", remover o `expect(fetchNfceHtml).not.toHaveBeenCalled()` (sobra `criada` + `saveNota` chamado). Trocar o caso "cai no fetch do servidor quando html é ausente" por:

```ts
it('rejeita quando html é ausente, vazio ou não-string', async () => {
  for (const html of [undefined, '', '   ', 123]) {
    vi.resetAllMocks()
    vi.mocked(notaExists).mockResolvedValue(false)
    const res = await handlePostNota({ qrUrl, html }, client)
    expect(res.status).toBe('rejeitada')
    expect(saveNota).not.toHaveBeenCalled()
  }
})
```

Manter os casos de página de bloqueio, chave divergente e `itensExcluidos`.
- `notas.test.ts`: remover o stub/import de `fetchNfceHtml`; os casos que dependiam do fetch server-side passam a mandar `html` no body; remover o caso "returns rejeitada ... when fetchNfceHtml throws" (não há mais fetch).
- `notas-rj.test.ts`: remover o caso do `SEFAZ_IP_BLOCKED` lançado pelo fetch e os asserts de "não chama fetch"; manter os fluxos com `html` fornecido.
- Deletar `server/nfce/fetch.test.ts` (cobria só `fetchNfceHtml`).

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- server/api`
Expected: FAIL (o handler ainda importa/chama `fetchNfceHtml`; mocks removidos).

- [ ] **Step 3: Exigir `html` em `server/api/notas.post.ts`**

Na etapa de obter o HTML: se `typeof body.html !== 'string' || !body.html.trim()` → `return { status: 'rejeitada', motivo: 'HTML da nota ausente. Reenvie pelo app.' }`. Remover o `else { html = await fetchNfceHtml(qrUrl) }` e todo o ramo de `SEFAZ_IP_BLOCKED`. Remover `fetchNfceHtml` do import. Manter a detecção de página de bloqueio sobre o `html` recebido (defesa em profundidade), o re-parse, a validação chave/UF e o `filterItens`. Atualizar o docstring do cabeçalho (sai a etapa "5. fetchNfceHtml — scrapes Sefaz page").

- [ ] **Step 4: Remover o fetch de `server/nfce/repository.ts`**

Deletar `fetchNfceHtml`, `FETCH_TIMEOUT_MS` e `BROWSER_USER_AGENT` (sem outros consumidores de produção — verificado).

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test`
Expected: PASS (suíte inteira verde).

- [ ] **Step 6: Commit**

```bash
git add server/api/notas.post.ts server/nfce/repository.ts server/api/notas-html.test.ts server/api/notas.test.ts server/api/notas-rj.test.ts
git rm server/nfce/fetch.test.ts
git commit -m "refactor: servidor exige html do cliente e nao busca mais a SEFAZ"
```

---

### Task 4: Verificação no simulador iOS + ajuste do Swift se preciso

**Files:**
- Modify: `app/capacitor/rj-ingest.ts` (só comentário)
- Modify (condicional): `ios/App/App/RjIngestPlugin.swift`

> Verificação **manual** (nenhum teste automatizado cobre o WebView real). SP é suficiente no simulador: não tem bot-defense, o WKWebView usa a rede residencial do Mac e renderiza a página igual a um device. Não re-validar o RJ aqui.

- [ ] **Step 1: Generalizar o comentário do bridge**

Em `app/capacitor/rj-ingest.ts`, trocar o texto que fala "do RJ" / "SEFAZ-RJ" por algo que valha pra qualquer estado (o símbolo `RjIngest` permanece).

- [ ] **Step 2: Rodar o app no simulador com uma nota real de SP**

Buildar o app e abrir no simulador iOS; escanear ou colar a URL de uma nota de SP.
Expected: a `RevisaoNota` aparece com a loja e os itens de SP; ao "Compartilhar", o resultado é `criada`.

- [ ] **Step 3 (condicional): Ajustar a heurística do Swift se der TIMEOUT**

Se o plugin não resolver pra SP (estoura `TIMEOUT`), ajustar o `FetchNavDelegate` em `ios/App/App/RjIngestPlugin.swift` (linha ~68) para detectar a nota carregada nos dois estados — ex.: comparação case-insensitive e/ou marcadores mais robustos que `"Chave de acesso"` + `"CNPJ"`. Repetir o Step 2 até gravar com sucesso.

- [ ] **Step 4: Commit**

```bash
git add app/capacitor/rj-ingest.ts ios/App/App/RjIngestPlugin.swift
git commit -m "chore: ingest generico e heuristica de carga valida pra SP e RJ"
```
