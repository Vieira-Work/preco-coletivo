# Fase 2 — App iOS: ingestão RJ por WebView + tela de revisão (Fluxo C) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No app iOS (Capacitor), escanear um QR do RJ, buscar a nota num WebView escondido, mostrar a tela de revisão (Fluxo C) e enviar ao backend (que já aceita `html` + `itensExcluidos`).

**Architecture:** Um plugin Capacitor nativo (`RjIngest`) abre um WKWebView escondido, deixa o F5 Shape rodar, lê o `outerHTML` da nota e devolve ao JS (mecanismo já provado no spike do gate). Um composable orquestra scan → html → parse → tela de revisão → `POST /api/notas`. O parser (`parseNfcePage`) vira compartilhado para o cliente exibir os itens; o backend re-parseia para persistir (confiança). SP continua server-side (sem WebView).

**Tech Stack:** Capacitor 8 (iOS/SPM), Swift + WKWebView, Nuxt 4/Vue 3, TypeScript, Vitest, `node-html-parser` (isomórfico).

**Spec:** `docs/superpowers/specs/2026-10-29-ingestao-rj-webview-design.md`

## Global Constraints

- **RJ** (chave começa com `33`) é buscado por **WKWebView escondido** no cliente; **SP** (`35`) continua **server-side** (sem WebView, sem tela de revisão nesta fase).
- CPF nunca é capturado/armazenado (o parser já não o expõe).
- Página de bloqueio da Sefaz = falha dura, mesmo com HTTP 200 (cliente e servidor).
- Só os **itens selecionados** são enviados/salvos; o backend já aplica `filterItens` e rejeita "todos excluídos".
- Fluxo C: os itens populam a tela de revisão; usuário desmarca; vê "🔒 sem CPF" + loja (fixa, pública); "Compartilhar preços" envia.
- Gate confirmado: WKWebView escondido (1×1, α≈0) passa no F5 Shape e lê o DOM (validado em simulador, IP wi-fi). Confirmação em IP de operadora fica para quando houver Xcode compatível com o device.
- O app é **SPA** empacotada no Capacitor; chama a API por uma **base URL configurável** (dev: servidor local; prod: API hospedada).

## Decisão em aberto (sinalizada ao dono)

O Fluxo C (revisão/consentimento) só se aplica a **RJ** nesta fase, porque só o RJ tem o HTML no cliente. SP segue no POST direto, sem revisão. Unificar SP na tela de revisão exigiria buscar SP também por WebView (o portal de SP não tem F5 Shape, provavelmente funciona) — fica como decisão/follow-up, fora deste plano.

## Review Focus

- **WebView devolve a página de bloqueio** (F5 Shape flagra no meio): o plugin rejeita; a UI oferece "tentar de novo"; nada é salvo. → Task 2 + Task 5.
- **WebView estoura o timeout** (rede lenta): o plugin rejeita com erro de timeout; a UI mostra erro, não fica em spinner infinito. → Task 2 + Task 5.
- **Usuário desmarca todos os itens** na revisão: o botão "Compartilhar" fica desabilitado (e o backend já rejeita). → Task 4.
- **QR de SP** (`35`): **não** chama o plugin WebView; usa o fluxo server-side. → Task 3.
- **`parseNfcePage` lança** no HTML retornado (layout inesperado): a tela de revisão mostra erro gracioso, não quebra. → Task 3 + Task 5.

---

### Task 1: Tornar `parseNfcePage` compartilhado (cliente + servidor)

**Files:**
- Move: `server/nfce/parse.ts` → `shared/nfce/parse.ts` (e `server/nfce/parse.test.ts` → `shared/nfce/parse.test.ts`)
- Modify: `server/api/notas.post.ts` e `server/nfce/repository.ts` (atualizar import para `#shared/nfce/parse` / caminho relativo correto)
- Modify: `server/nfce/selecao.ts` (import de tipo `NfceData`)

**Interfaces:**
- Produces: `parseNfcePage(html: string): NfceData` e os tipos `NfceData`, `NfceItem`, `NfceEstabelecimento` importáveis de `#shared/nfce/parse` tanto no cliente quanto no servidor.

- [ ] **Step 1: Mover os arquivos e atualizar imports** (sem mudar a lógica do parser).
- [ ] **Step 2: Rodar a suíte e confirmar verde**

Run: `npx vitest run`
Expected: mesmos testes passando (os 60 unitários; os 3 de integração Supabase seguem falhando por env, pré-existente).

- [ ] **Step 3: Confirmar importabilidade no cliente** — um teste em `shared/nfce/parse.test.ts` que roda em ambiente `jsdom`/browser do Vitest e parseia o fixture, provando que `node-html-parser` funciona fora do Node server.

```ts
// @vitest-environment jsdom
it('parseNfcePage roda em ambiente de navegador', () => {
  expect(parseNfcePage(fixtureHtml).chaveAcesso).toMatch(/^\d{44}$/)
})
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run shared/nfce/parse.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/nfce/parse.ts shared/nfce/parse.test.ts server/api/notas.post.ts server/nfce/repository.ts server/nfce/selecao.ts
git commit -m "refactor: mover parseNfcePage para shared (usável no cliente)"
```

---

### Task 2: Plugin Capacitor `RjIngest` (nativo Swift + ponte TS)

**Files:**
- Create: `ios/App/App/RjIngestPlugin.swift` (CAPPlugin + WKWebView escondido — base no spike já validado)
- Create: `app/plugins/rj-ingest.ts` (registra o plugin: `registerPlugin<RjIngest>('RjIngest')` + tipos)
- Test: `app/plugins/rj-ingest.test.ts` (lado TS, com a ponte nativa mockada)

**Interfaces:**
- Produces: `RjIngest.fetchNota(options: { qrUrl: string; timeoutMs?: number }): Promise<{ html: string }>`.
  - Resolve com o `outerHTML` quando a nota carrega (DOM contém "Chave de acesso" + "CNPJ").
  - Rejeita com código `SEFAZ_BLOCKED` se o DOM contém "bloqueia acessos", e `TIMEOUT` se exceder `timeoutMs` (default 30000).

- [ ] **Step 1: Implementar o nativo** `RjIngestPlugin.swift` — `@objc(RjIngestPlugin) class ... : CAPPlugin` com `@objc func fetchNota(_ call: CAPPluginCall)`: lê `qrUrl`, cria WKWebView escondido (1×1, α≈0) na key window, carrega, no `didFinish` lê `document.body.innerText` para decidir e `document.documentElement.outerHTML` para devolver; `call.resolve(["html": ...])` / `call.reject(msg, code)`. Registrar o plugin (Package.swift / `CAPBridgedPlugin`).

- [ ] **Step 2: Criar a ponte TS** `app/plugins/rj-ingest.ts` com `registerPlugin` e a interface `RjIngest` acima.

- [ ] **Step 3: Teste TS com a ponte mockada** — `app/plugins/rj-ingest.test.ts`:

```ts
it('mapeia a rejeição SEFAZ_BLOCKED do nativo', async () => {
  // mock de @capacitor/core registerPlugin devolvendo um fetchNota que rejeita com code SEFAZ_BLOCKED
  await expect(rjIngest.fetchNota({ qrUrl })).rejects.toMatchObject({ code: 'SEFAZ_BLOCKED' })
})
```

- [ ] **Step 4: Rodar o teste TS**

Run: `npx vitest run app/plugins/rj-ingest.test.ts`
Expected: PASS

- [ ] **Step 5: Verificação no simulador (nativo não é unit-testável)** — chamar `RjIngest.fetchNota({ qrUrl: <nota real RJ> })` a partir de um botão/efeito temporário e observar no console:

Run: abrir no Xcode (simulador iPhone 16e/iOS 26.x), rodar, acionar.
Expected: log com `html.length > 1000` contendo "Chave de acesso" (equivalente ao `NOTA_OK len=1319` do gate). Remover o acionador temporário após observar.

- [ ] **Step 6: Commit**

```bash
git add ios/App/App/RjIngestPlugin.swift app/plugins/rj-ingest.ts app/plugins/rj-ingest.test.ts
git commit -m "feat: plugin Capacitor RjIngest (WKWebView escondido retorna HTML da nota)"
```

---

### Task 3: Composable `useNotaIngest` (orquestra scan → html → parsed)

**Files:**
- Create: `app/composables/useNotaIngest.ts`
- Test: `app/composables/useNotaIngest.test.ts`

**Interfaces:**
- Consumes: `RjIngest.fetchNota` (Task 2), `parseNfcePage` (Task 1), `extractQrParam`/`parseChaveFromQrParam` (`#shared/nfce/chave`).
- Produces: `ingest(qrUrl: string): Promise<IngestResult>` onde
  `type IngestResult = { uf: 'RJ'; qrUrl: string; html: string; data: NfceData } | { uf: 'SP'; qrUrl: string }`.
  - RJ (chave `33`): chama `RjIngest.fetchNota` → `html`, parseia com `parseNfcePage` → `data`.
  - SP (`35`): retorna só `{ uf: 'SP', qrUrl }` (servidor buscará).
  - Propaga erros do plugin (`SEFAZ_BLOCKED`, `TIMEOUT`) e de parse.

- [ ] **Step 1: Escrever os testes que falham** (mockando `rj-ingest` e usando o fixture):

```ts
it('RJ: busca via plugin e devolve data parseada', async () => {
  // mock RjIngest.fetchNota -> { html: rjFixture }
  const r = await ingest(rjQrUrl)
  expect(r).toMatchObject({ uf: 'RJ', html: expect.any(String) })
  expect(r.data.estabelecimento.uf).toBe('RJ')
})
it('SP: não chama o plugin, devolve só o qrUrl', async () => {
  const r = await ingest(spQrUrl)
  expect(r).toEqual({ uf: 'SP', qrUrl: spQrUrl })
  expect(RjIngest.fetchNota).not.toHaveBeenCalled()
})
it('propaga erro quando parseNfcePage lança no html do plugin', async () => {
  // fetchNota -> { html: '<lixo>' }
  await expect(ingest(rjQrUrl)).rejects.toBeTruthy()
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run app/composables/useNotaIngest.test.ts`
Expected: FAIL ("ingest is not defined")

- [ ] **Step 3: Implementar `useNotaIngest`** em `app/composables/useNotaIngest.ts` conforme a interface.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run app/composables/useNotaIngest.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/composables/useNotaIngest.ts app/composables/useNotaIngest.test.ts
git commit -m "feat: useNotaIngest (roteia RJ via WebView, SP server-side)"
```

---

### Task 4: Tela de revisão (Fluxo C)

**Files:**
- Create: `app/components/RevisaoNota.vue`
- Test: `app/components/RevisaoNota.test.ts`

**Interfaces:**
- Consumes: `NfceData` (Task 1).
- Produces: componente com prop `:data="NfceData"`; mostra loja (fixa), lista de itens com checkbox (todos marcados por padrão), selo "🔒 CPF não é capturado"; emite `@compartilhar="(itensExcluidos: number[]) => void"`. O botão "Compartilhar preços" fica **desabilitado** quando todos os itens estão desmarcados.

- [ ] **Step 1: Escrever os testes que falham** (`@nuxt/test-utils`/`@vue/test-utils`):

```ts
it('renderiza um item por linha e a loja', () => { /* monta com data de 2 itens; espera 2 linhas + razaoSocial */ })
it('emite os índices desmarcados ao compartilhar', async () => { /* desmarca item 0, clica compartilhar; espera emit [0] */ })
it('desabilita compartilhar quando todos desmarcados', async () => { /* desmarca todos; botão disabled */ })
it('exibe o selo de CPF não capturado', () => { /* texto /sem CPF|CPF não/i presente */ })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run app/components/RevisaoNota.test.ts`
Expected: FAIL (componente não existe)

- [ ] **Step 3: Implementar `RevisaoNota.vue`** conforme a interface.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run app/components/RevisaoNota.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/components/RevisaoNota.vue app/components/RevisaoNota.test.ts
git commit -m "feat: tela de revisão Fluxo C (itens desmarcáveis, sem CPF)"
```

---

### Task 5: Fiar o fluxo na página de scan

**Files:**
- Modify: `app/pages/index.vue` (seção `<script setup>` + template da área de scan)
- Test: `app/pages/index.ingest.test.ts`

**Interfaces:**
- Consumes: `useNotaIngest.ingest` (Task 3), `RevisaoNota` (Task 4).
- Fluxo: scan/cola → `ingest(qrUrl)` → se **RJ**, mostra `RevisaoNota` (loading enquanto o WebView busca) → "Compartilhar" → `POST /api/notas { qrUrl, html, itensExcluidos }`. Se **SP**, mantém o POST direto atual `{ qrUrl }`. Erros (`SEFAZ_BLOCKED`/`TIMEOUT`/parse) viram mensagem com opção de repetir; nada é enviado.

- [ ] **Step 1: Escrever os testes que falham** (`@nuxt/test-utils`, mockando `ingest` e `$fetch`):

```ts
it('RJ: após ingest, mostra a revisão e só então faz POST com html+itensExcluidos', async () => { /* ... */ })
it('SP: faz POST direto com apenas qrUrl, sem revisão', async () => { /* ... */ })
it('RJ bloqueado: mostra erro e NÃO faz POST', async () => { /* ingest rejeita SEFAZ_BLOCKED */ })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run app/pages/index.ingest.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar a fiação** em `index.vue` (estado: `ingestResult`, `loadingIngest`, erro; render condicional de `RevisaoNota`).

- [ ] **Step 4: Rodar e ver passar + suíte**

Run: `npx vitest run app/pages/index.ingest.test.ts && npx vitest run`
Expected: PASS (unitários verdes; integração Supabase segue pendente de env).

- [ ] **Step 5: Commit**

```bash
git add app/pages/index.vue app/pages/index.ingest.test.ts
git commit -m "feat: fluxo de scan RJ com tela de revisão antes de enviar"
```

---

### Task 6: Build SPA + base URL da API para o Capacitor

**Files:**
- Modify: `nuxt.config.ts` (`ssr: false` para o alvo do app / preset estático; `runtimeConfig.public.apiBase`)
- Modify: `capacitor.config.ts` (`webDir` apontando para a saída do build estático, ex.: `.output/public`)
- Modify: `app/pages/index.vue` (usar `apiBase` no `$fetch` em vez de caminho relativo quando no app)
- Create: `docs/superpowers/notes/build-ios.md` (passos: `npm run generate` → `npx cap copy ios` → `npx cap open ios` → Run)

**Interfaces:**
- Produces: `useRuntimeConfig().public.apiBase` como base das chamadas à API no app; webDir do Capacitor servindo a SPA gerada.

- [ ] **Step 1: Configurar `ssr:false`/geração estática e `apiBase`; ajustar `webDir`.**
- [ ] **Step 2: Gerar e copiar**

Run: `npm run generate && npx cap copy ios`
Expected: build conclui; `ios/App/App/public` populado com a SPA.

- [ ] **Step 3: Smoke no simulador** — `npx cap open ios`, Run; o app carrega a UI do Nuxt (não o placeholder) e um scan RJ real percorre scan → revisão → POST → confirmação.
Expected: fluxo completo observado (documentado como verificação de simulador).

- [ ] **Step 4: Commit**

```bash
git add nuxt.config.ts capacitor.config.ts app/pages/index.vue docs/superpowers/notes/build-ios.md
git commit -m "build: SPA do Nuxt no Capacitor + base URL de API configurável"
```

---

## Verificação nativa vs. unitária

Tasks 1, 3, 4, 5 são TDD por Vitest. As partes **nativas** (Task 2 passo 5, Task 6 passo 3) não são unit-testáveis — a verificação é **observação no simulador**, com o critério explícito em cada passo (o mesmo tipo de evidência do gate: `html` com "Chave de acesso", fluxo completo na tela). O `parseNfcePage` compartilhado garante que a lógica de interpretação continua coberta por testes dos dois lados.
