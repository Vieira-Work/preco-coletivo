# Backend: ingestão de NFC-e por HTML fornecido pelo cliente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que `POST /api/notas` receba o HTML da nota já buscado pelo cliente (o app, via WebView) e persista apenas os itens que o usuário escolheu compartilhar, mantendo o caminho server-side de SP intacto.

**Architecture:** Toda a mudança vive em `handlePostNota` (server/api/notas.post.ts) mais um módulo puro novo de seleção de itens. Quando o body traz um `html` válido, pula-se `fetchNfceHtml`; caso contrário, o fluxo atual (fetch no servidor) continua. A validação de que a chave/UF do HTML batem com o QR permanece obrigatória — é a fronteira de confiança para HTML vindo do cliente. A filtragem de itens é uma função pura testada isoladamente; `saveNota` não muda (recebe um `NfceData` já filtrado).

**Tech Stack:** TypeScript, Nuxt 4 (h3), Vitest. Parser `node-html-parser` via `parseNfcePage`.

**Spec:** `docs/superpowers/specs/2026-10-29-ingestao-rj-webview-design.md`

## Global Constraints

- CPF nunca é capturado nem armazenado (o parser já não o expõe em `NfceData`).
- A página de bloqueio da Sefaz é falha dura mesmo com HTTP 200 — não parsear nem salvar.
- Validar sempre que `parseNfcePage(html).chaveAcesso === chave` e a UF bate com o estado da chave (`33`→RJ, senão SP). Vale também para HTML fornecido pelo cliente.
- Item desmarcado = não persistido (nem `item_nota` nem `observacao_preco`).
- `nota.valor_total` continua sendo o total impresso na nota (`data.valorTotal`), não a soma dos itens mantidos.
- Caminho de SP (fetch no servidor quando não há `html`) permanece inalterado.

## Review Focus

- **`html` é a página de bloqueio da Sefaz** (cliente buscou mas foi barrado): rejeitar com motivo claro, sem salvar. → Task 2.
- **`html` é uma nota válida de chave diferente do `qrUrl`** (HTML trocado/forjado): rejeitar. → Task 2.
- **`itensExcluidos` com índices fora de faixa, negativos ou repetidos**: ignorar os inválidos, nunca quebrar. → Task 3.
- **`itensExcluidos` exclui todos os itens**: rejeitar ("nada para compartilhar"), não salvar nota vazia. → Task 3.
- **`html` ausente, string vazia ou tipo errado**: tratar como "não fornecido" e cair no fetch do servidor (comportamento atual preservado). → Task 1.

---

### Task 1: Aceitar `html` fornecido e pular o fetch quando presente

**Files:**
- Modify: `server/api/notas.post.ts` (assinatura e corpo de `handlePostNota`; tipo do body no handler h3)
- Test: `server/api/notas-html.test.ts` (criar; seguir o padrão de `server/api/notas-rj.test.ts`, que mocka `../nfce/repository.js` e chama `handlePostNota` com um client falso)

**Interfaces:**
- Consumes: `fetchNfceHtml`, `notaExists`, `saveNota` (de `../nfce/repository`, mockados no teste); `parseNfcePage`; `extractQrParam`, `parseChaveFromQrParam`, `matchesQrState`.
- Produces: `handlePostNota(body: { qrUrl: unknown; html?: unknown; itensExcluidos?: unknown }, client: SupabaseClient): Promise<PostNotaResponse>` — quando `html` é string não-vazia, usa-o e NÃO chama `fetchNfceHtml`.

- [ ] **Step 1: Escrever o teste que falha** em `server/api/notas-html.test.ts`

Reusar o helper do `notas-rj.test.ts` para montar um HTML de nota RJ válido para `chave` (ler o fixture SP e trocar chave e `SP`→`RJ`).

```ts
it('usa o html fornecido e não chama o fetch da Sefaz', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  vi.mocked(saveNota).mockResolvedValue(true)
  expect(await handlePostNota({ qrUrl, html: rjHtml }, client)).toEqual({ status: 'criada' })
  expect(fetchNfceHtml).not.toHaveBeenCalled()
  expect(saveNota).toHaveBeenCalled()
})

it('cai no fetch do servidor quando html é ausente, vazio ou não-string', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  vi.mocked(fetchNfceHtml).mockResolvedValue(rjHtml)
  vi.mocked(saveNota).mockResolvedValue(true)
  for (const html of [undefined, '', '   ', 123]) {
    vi.clearAllMocks()
    vi.mocked(notaExists).mockResolvedValue(false)
    vi.mocked(fetchNfceHtml).mockResolvedValue(rjHtml)
    vi.mocked(saveNota).mockResolvedValue(true)
    await handlePostNota({ qrUrl, html }, client)
    expect(fetchNfceHtml).toHaveBeenCalledOnce()
  }
})
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `npx vitest run server/api/notas-html.test.ts`
Expected: FAIL (o `html` ainda é ignorado; `fetchNfceHtml` é chamado mesmo com html presente).

- [ ] **Step 3: Implementar o branch de html em `handlePostNota`**

Ampliar o tipo do body para `{ qrUrl: unknown; html?: unknown; itensExcluidos?: unknown }`. Logo antes do passo 5 (fetch), definir `const html = typeof body.html === 'string' && body.html.trim() ? body.html : null`. Se `html` existir, usá-lo direto; senão `await fetchNfceHtml(qrUrl)` como hoje (mantendo o `try/catch` de `SEFAZ_IP_BLOCKED`). Atualizar também o tipo lido em `readBody` no handler h3.

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `npx vitest run server/api/notas-html.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/api/notas.post.ts server/api/notas-html.test.ts
git commit -m "feat: aceitar html pré-buscado pelo cliente em POST /api/notas"
```

---

### Task 2: Rejeitar HTML fornecido que seja bloqueio ou de chave divergente

**Files:**
- Modify: `server/api/notas.post.ts` (`handlePostNota`)
- Test: `server/api/notas-html.test.ts`

**Interfaces:**
- Consumes: o branch de `html` da Task 1.
- Produces: quando `html` é a página de bloqueio → `{ status: 'rejeitada', motivo: ~/bloqueou|bloqueio/ }`; quando a chave parseada ≠ chave do QR → `{ status: 'rejeitada' }` (reusa a checagem já existente em `notas.post.ts` que compara `data.chaveAcesso` e UF).

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('rejeita html que é a página de bloqueio da Sefaz', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  const res = await handlePostNota({ qrUrl, html: 'nosso serviço bloqueia acessos provenientes desses endereços IP' }, client)
  expect(res.status).toBe('rejeitada')
  expect(saveNota).not.toHaveBeenCalled()
})

it('rejeita html de uma nota com chave diferente do QR', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  const res = await handlePostNota({ qrUrl, html: spHtml /* chave SP, não bate com o qrUrl RJ */ }, client)
  expect(res.status).toBe('rejeitada')
  expect(saveNota).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run server/api/notas-html.test.ts`
Expected: FAIL no caso do bloqueio (hoje `parseNfcePage` lançaria uma mensagem genérica, ou o branch não detecta o bloqueio). O caso de chave divergente pode já passar via a checagem existente — confirmar.

- [ ] **Step 3: Implementar a detecção de bloqueio no HTML fornecido**

No branch de `html`, antes de `parseNfcePage`, se `/bloqueia acessos provenientes|mensagem de bloqueio/i.test(html)` → retornar `{ status: 'rejeitada', motivo: 'A consulta no app foi bloqueada pela Sefaz. Tente novamente.' }`. A divergência de chave/UF continua coberta pela checagem existente após o parse.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run server/api/notas-html.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/api/notas.post.ts server/api/notas-html.test.ts
git commit -m "feat: rejeitar html de bloqueio ou de chave divergente"
```

---

### Task 3: Persistir apenas os itens selecionados

**Files:**
- Create: `server/nfce/selecao.ts`
- Test: `server/nfce/selecao.test.ts` (unitário puro)
- Modify: `server/api/notas.post.ts` (`handlePostNota`)
- Test: `server/api/notas-html.test.ts` (integração do branch)

**Interfaces:**
- Produces: `filterItens(data: NfceData, excluidos: number[]): NfceData` — retorna uma cópia de `data` com `itens` sem os índices em `excluidos`; índices inválidos (fora de faixa, negativos, repetidos) são ignorados; `valorTotal`, `estabelecimento`, `chaveAcesso`, `dataEmissao` inalterados.
- Consumes (em `handlePostNota`): `filterItens`, aplicado ao `NfceData` parseado antes de `saveNota`. `body.itensExcluidos` só é usado se for `number[]`.

- [ ] **Step 1: Escrever o teste puro que falha** em `server/nfce/selecao.test.ts`

Construir `NfceData` na mão (2 itens), sem HTML.

```ts
it('remove os itens nos índices informados', () => {
  expect(filterItens(data2itens, [0]).itens).toHaveLength(1)
  expect(filterItens(data2itens, [0]).itens[0]).toEqual(data2itens.itens[1])
})
it('ignora índices fora de faixa, negativos e repetidos', () => {
  expect(filterItens(data2itens, [5, -1, 0, 0]).itens).toHaveLength(1)
})
it('preserva valorTotal e estabelecimento', () => {
  const out = filterItens(data2itens, [0])
  expect(out.valorTotal).toBe(data2itens.valorTotal)
  expect(out.estabelecimento).toEqual(data2itens.estabelecimento)
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run server/nfce/selecao.test.ts`
Expected: FAIL com "filterItens is not defined".

- [ ] **Step 3: Implementar `filterItens` em `server/nfce/selecao.ts`**

Normalizar `excluidos` para um `Set` de inteiros válidos (`0 <= i < data.itens.length`) e retornar `{ ...data, itens: data.itens.filter((_, i) => !set.has(i)) }`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run server/nfce/selecao.test.ts`
Expected: PASS

- [ ] **Step 5: Escrever o teste de integração que falha** em `server/api/notas-html.test.ts`

```ts
it('salva só os itens não excluídos', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  vi.mocked(saveNota).mockResolvedValue(true)
  await handlePostNota({ qrUrl, html: rjHtml2itens, itensExcluidos: [0] }, client)
  expect(saveNota).toHaveBeenCalledWith(client, expect.objectContaining({ itens: expect.toHaveLength(1) }))
})
it('rejeita quando todos os itens são excluídos', async () => {
  vi.mocked(notaExists).mockResolvedValue(false)
  const res = await handlePostNota({ qrUrl, html: rjHtml2itens, itensExcluidos: [0, 1] }, client)
  expect(res.status).toBe('rejeitada')
  expect(saveNota).not.toHaveBeenCalled()
})
```

Nota: `rjHtml2itens` precisa de uma nota com ≥2 itens. Se não houver fixture, o implementador captura/constrói um HTML de 2 itens no padrão do parser, ou testa o caso "todos excluídos" com uma nota de 1 item e `itensExcluidos: [0]`.

- [ ] **Step 6: Rodar e ver falhar**

Run: `npx vitest run server/api/notas-html.test.ts`
Expected: FAIL (itens ainda não filtrados; não há guarda de "todos excluídos").

- [ ] **Step 7: Ligar `filterItens` em `handlePostNota`**

Após o parse e a validação de chave/UF: se `Array.isArray(body.itensExcluidos)` e todos forem `number`, aplicar `filterItens`. Se o resultado tiver `itens.length === 0`, retornar `{ status: 'rejeitada', motivo: 'Nenhum item selecionado para compartilhar.' }`. Caso contrário, `saveNota(client, dataFiltrada)`.

- [ ] **Step 8: Rodar e ver passar (arquivo e suíte unitária)**

Run: `npx vitest run server/api/notas-html.test.ts server/nfce/selecao.test.ts`
Expected: PASS
Depois: `npx vitest run` — confirmar que os unitários seguem verdes (os 3 arquivos de integração Supabase continuam falhando por falta de env; são pré-existentes e não contam).

- [ ] **Step 9: Commit**

```bash
git add server/nfce/selecao.ts server/nfce/selecao.test.ts server/api/notas.post.ts server/api/notas-html.test.ts
git commit -m "feat: persistir apenas os itens selecionados pelo usuário"
```

---

## Fora deste plano (próximo, após o spike)

O app iOS — Capacitor (SPA + API hospedada), o plugin de WKWebView fora-da-tela que lê o DOM, e a tela de revisão (Fluxo C) — é um segundo plano. Ele depende do **spike de viabilidade no Simulador iOS** que o design manda rodar primeiro: confirmar que (a) WKWebView passa no F5 Shape e (b) a versão fora-da-tela também passa, além de qual plugin permite `evaluateJavaScript`/leitura do DOM. Só com esse resultado as interfaces do #2 podem ser fixadas com honestidade.
