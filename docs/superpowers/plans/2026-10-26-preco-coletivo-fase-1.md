# Preço Coletivo — Fase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a web app where a person scans the QR code of a São Paulo NFC-e, the server scrapes the public Sefaz page, discards the CPF, and stores establishment + items + prices; anyone can then search a product and see its price history per establishment.

**Architecture:** Nuxt 4 full-stack. The browser reads the QR and POSTs its URL to a Nitro server route (scraping must be server-side — Sefaz blocks browser CORS). The server parses the access key, rejects non-SP notes before scraping, fetches and parses the Sefaz HTML with a deterministic parser, and writes to Supabase (Postgres) through a thin data-access layer. Reads are public; writes happen only through the ingestion route using the service key. Pure logic (key parsing, HTML parsing) is isolated from I/O so it is unit-testable without network or DB.

**Tech Stack:** Nuxt 4, TypeScript, Supabase (Postgres), Vitest. Browser QR-reader library is the builder's choice.

**Spec:** `docs/superpowers/specs/2026-10-26-preco-coletivo-design.md`

## Global Constraints

- Platform: Nuxt 4 + Supabase. Strict layered architecture matching the author's other Nuxt projects (pure logic separated from I/O and UI).
- The consumer CPF appears on the Sefaz page and MUST NEVER be extracted, logged, or stored in any table.
- Deduplication is by the 44-digit access key (`chave_acesso`). The same note submitted twice must not produce duplicate price observations.
- Only São Paulo is implemented. UF is identified by the first 2 digits of the access key; `35` = SP. The data model carries a `uf` column for future growth but rejects non-SP on ingestion.
- No authentication: both reading and submitting are anonymous. Public read, writes only via the server ingestion route.
- A note is immutable in Fase 1. The `nota` table has a `status` column defaulting to `'ativa'`, reserved for future cancellation handling but not otherwise used.
- The price-history grain (`observacao_preco`) is decoupled from the raw note item and carries a nullable `produto_canonico_id`, reserved for the Fase 2 AI normalization.

## Review Focus

- **Nota de outro estado** (access key not starting with `35`): rejected *before* any scrape, with a clear reason, not a 500. → Task 2 + Task 5.
- **Nota já cadastrada** (same `chave_acesso` resubmitted): idempotent — returns "já existe", creates zero new price observations. → Task 5.
- **Página da Sefaz indisponível ou HTML inesperado** (timeout, markup changed): surfaces a visible error, stores nothing partial. → Task 3 (parser throws on unexpected HTML) + Task 5 (fetch failure maps to error response).
- **QR ilegível ou URL que não é de NFC-e SP** (missing `p` param, foreign domain): rejected with a message, does not crash. → Task 2.
- **CPF presente na página**: never persisted. A test asserts no table/column ever receives the CPF value after a full ingestion. → Task 3 + Task 5.

---

### Task 1: Spike — confirm the Sefaz QR scrape is feasible

**Goal:** De-risk the load-bearing assumption before building anything on top of it. Throwaway task — no production code, minimal/no tests.

**Files:**
- Create: `spike/fetch-nfce.ts` (throwaway, deleted or ignored after)
- Create: `spike/fixtures/*.html` (saved real pages — keep these; Task 3 reuses them as test fixtures)

- [ ] **Step 1:** Write a tiny script that does a plain `fetch` (GET) of 3–4 real SP NFC-e QR URLs (the author can supply more; one is in the spec) and saves each response body to `spike/fixtures/<chave>.html`.

- [ ] **Step 2:** Run it and inspect each saved file. Confirm the item list, establishment, address, totals and date are present in the raw HTML — i.e. no CAPTCHA page, no "session required" redirect, no JS-rendered-only content.

- [ ] **Step 3:** If any note returns a CAPTCHA/session wall instead of the data, STOP and report back — the ingestion architecture must change (e.g. the HTML comes from the user's already-rendered page). Do not proceed to Task 2 until the direct GET is confirmed to work.

- [ ] **Step 4:** Keep at least 2 saved HTML files as fixtures for Task 3 (one with a single item, one with multiple items including a repeated item and a discount, like the spec's example). Commit the fixtures.

```bash
git add spike/fixtures
git commit -m "chore: save real NFC-e HTML fixtures from scrape spike"
```

---

### Task 2: Project scaffold, access-key parsing, and QR URL validation

**Files:**
- Create: Nuxt 4 project at repo root (`nuxt.config.ts`, `package.json`, `app/`, `server/`, etc.)
- Create: `shared/nfce/chave.ts`
- Test: `shared/nfce/chave.test.ts`
- Create: `vitest.config.ts`

**Interfaces:**
- Produces:
  - `extractQrParam(url: string): string | null` — returns the raw `p` query-string value, or `null` if the URL is not a SP NFC-e consult URL (wrong host/path or missing `p`).
  - `parseChaveFromQrParam(p: string): string` — splits `p` on `|`, returns field 0 (the 44-digit access key). Throws `Error` if field 0 is not exactly 44 digits.
  - `ufFromChave(chave: string): string` — returns the first 2 characters of the key.
  - `isSaoPaulo(chave: string): boolean` — `ufFromChave(chave) === '35'`.

- [ ] **Step 1: Scaffold the Nuxt 4 app and Vitest.** Initialize the project, add Vitest with a config that includes `shared/` and `server/`. Verify `npm run dev` boots and `npx vitest run` runs (zero tests is fine).

- [ ] **Step 2: Write the failing tests** in `shared/nfce/chave.test.ts`:

```ts
// extractQrParam returns the p value for a real SP consult URL
// extractQrParam returns null when host is not nfce.fazenda.sp.gov.br
// extractQrParam returns null when the p param is absent
// parseChaveFromQrParam returns the 44-digit key from "<chave>|2|1|1|<hash>"
// parseChaveFromQrParam throws when field 0 is not 44 digits
// ufFromChave("35261003843785...") === "35"
// isSaoPaulo returns true for a 35... key, false for a 33... (RJ) key
```

Use the spec's real `p` value for the happy-path assertions.

- [ ] **Step 3: Run the tests, verify they fail** (`npx vitest run shared/nfce/chave.test.ts`). Expected: FAIL (module not found).

- [ ] **Step 4: Implement** the four functions in `shared/nfce/chave.ts` with the signatures above.

- [ ] **Step 5: Run the tests, verify they pass.**

- [ ] **Step 6: Commit** (`feat: nfce access-key parsing and QR URL validation`).

---

### Task 3: Deterministic NFC-e HTML parser

**Files:**
- Create: `server/nfce/parse.ts`
- Test: `server/nfce/parse.test.ts`
- Uses fixtures: `spike/fixtures/*.html` (from Task 1)

**Interfaces:**
- Produces:
  - Types:
    ```ts
    interface NfceEstabelecimento { cnpj: string; razaoSocial: string; endereco: string; municipio: string; uf: string }
    interface NfceItem { descricao: string; codigoInterno: string; quantidade: number; unidade: string; valorUnitario: number; valorTotal: number }
    interface NfceData { chaveAcesso: string; estabelecimento: NfceEstabelecimento; itens: NfceItem[]; valorTotal: number; dataEmissao: string /* ISO 8601 */ }
    ```
  - `parseNfcePage(html: string): NfceData` — parses the Sefaz consult HTML. Throws `Error` if required fields (establishment, at least one item, total, date) cannot be found.

- [ ] **Step 1: Write the failing tests** in `server/nfce/parse.test.ts`, loading the committed fixtures:

```ts
// parses the multi-item fixture: estabelecimento.cnpj === "03843785000233",
//   razaoSocial, endereco/municipio === "GUARATINGUETA", uf === "SP"
// itens has 5 entries; first is { descricao: "Leite Parmalat UHT 1",
//   valorUnitario: 5.55, valorTotal: 5.55, quantidade: 1, unidade: "UN" }
// valorTotal === 19.79; dataEmissao parses to 2026-10-26T11:39:25 (ISO)
// chaveAcesso === the 44-digit key
// the returned object (JSON.stringify) does NOT contain the CPF "15074999731"
//   nor the formatted "150.749.997-31"  <-- Review Focus: CPF never extracted
// parseNfcePage(<truncated/garbage html>) throws
```

- [ ] **Step 2: Run the tests, verify they fail** (parser not implemented).

- [ ] **Step 3: Implement `parseNfcePage`** in `server/nfce/parse.ts`. Use an HTML parsing library (builder's choice, e.g. `node-html-parser` or `cheerio`) to read the document structure; do not regex the whole page. Normalize BR-formatted numbers (`5,55` → `5.55`) and the `dd/mm/yyyy hh:mm:ss` timestamp to ISO. Extract only the fields in `NfceData` — never read the CPF node.

- [ ] **Step 4: Run the tests, verify they pass.**

- [ ] **Step 5: Commit** (`feat: deterministic NFC-e HTML parser`).

---

### Task 4: Supabase schema and migrations

**Files:**
- Create: `supabase/migrations/0001_init.sql`
- Create: `supabase/config.toml` (via `supabase init`)

**Interfaces:**
- Produces these tables (later tasks depend on these exact names/columns):
  - `estabelecimento(id uuid pk default gen_random_uuid(), cnpj text unique not null, razao_social text not null, endereco text, municipio text, uf text not null, created_at timestamptz default now())`
  - `nota(id uuid pk, chave_acesso text unique not null, estabelecimento_id uuid references estabelecimento, data_emissao timestamptz not null, valor_total numeric not null, status text not null default 'ativa', created_at timestamptz default now())`
  - `item_nota(id uuid pk, nota_id uuid references nota not null, descricao text not null, codigo_interno text, quantidade numeric, unidade text, valor_unitario numeric not null, valor_total numeric)`
  - `observacao_preco(id uuid pk, item_nota_id uuid references item_nota not null, estabelecimento_id uuid references estabelecimento not null, descricao text not null, valor_unitario numeric not null, data timestamptz not null, produto_canonico_id uuid, created_at timestamptz default now())`

- [ ] **Step 1:** Run `supabase init` and write `0001_init.sql` creating the four tables above, plus indexes on `nota.chave_acesso`, `estabelecimento.cnpj`, and `observacao_preco.descricao`.

- [ ] **Step 2:** Enable RLS on all four tables. Add a `SELECT` policy `using (true)` on `estabelecimento`, `item_nota`, and `observacao_preco` (public read). No insert/update/delete policies — writes go through the server route with the service-role key, which bypasses RLS.

- [ ] **Step 3:** Run `supabase start` then `supabase db reset` and confirm the migration applies cleanly.

- [ ] **Step 4: Commit** (`feat: supabase schema for establishments, notes, items, price observations`).

---

### Task 5: Ingestion — data-access layer and the POST /api/notas route

**Files:**
- Create: `server/nfce/repository.ts`
- Create: `server/api/notas.post.ts`
- Test: `server/nfce/repository.test.ts` (integration, against local Supabase)
- Test: `server/api/notas.test.ts`

**Interfaces:**
- Consumes: `extractQrParam`, `parseChaveFromQrParam`, `isSaoPaulo` (Task 2); `parseNfcePage`, `NfceData` (Task 3); the schema (Task 4).
- Produces:
  - `notaExists(client, chaveAcesso: string): Promise<boolean>`
  - `saveNota(client, data: NfceData): Promise<void>` — upserts the `estabelecimento` by `cnpj`, inserts the `nota`, its `item_nota` rows, and one `observacao_preco` per item, all in one logical unit. Idempotent by `chave_acesso`: if the note already exists, it is a no-op.
  - `fetchNfceHtml(url: string): Promise<string>` — GET the Sefaz page; throws on non-200 or timeout.
  - Route `POST /api/notas` with body `{ qrUrl: string }` returning `{ status: 'criada' | 'ja_existe' | 'rejeitada'; motivo?: string }`.

- [ ] **Step 1: Write the failing repository tests** (against `supabase start`), seeding via `saveNota` with a parsed fixture:

```ts
// saveNota inserts 1 estabelecimento, 1 nota, 5 item_nota, 5 observacao_preco
// saveNota twice with the same chave_acesso => still 1 nota, 5 observacao_preco
//   (idempotent)  <-- Review Focus: dedup
// after saveNota, no row in any table contains the CPF string  <-- Review Focus
// notaExists returns true after save, false for an unknown key
```

- [ ] **Step 2: Write the failing route tests** for `POST /api/notas`:

```ts
// foreign-state qrUrl (chave starts 33...) => 200 { status: 'rejeitada',
//   motivo: /São Paulo/ } and fetchNfceHtml is never called  <-- Review Focus
// malformed qrUrl (no p param / wrong host) => { status: 'rejeitada' }
// a note already in the DB => { status: 'ja_existe' }, no new observations
// Sefaz fetch throwing => { status: 'rejeitada', motivo: /indisponível/ }
//   and nothing is persisted  <-- Review Focus
// valid new SP qrUrl (fetch stubbed to return a fixture) => { status: 'criada' }
```

Stub `fetchNfceHtml` to return a fixture so the route test does not hit the network.

- [ ] **Step 3: Run both test files, verify they fail.**

- [ ] **Step 4: Implement** `repository.ts` and `notas.post.ts`. The route orders checks cheapest-first: `extractQrParam` → `parseChaveFromQrParam` → `isSaoPaulo` (reject before any network) → `notaExists` (short-circuit to `ja_existe`) → `fetchNfceHtml` → `parseNfcePage` → `saveNota`. Map each failure to a `rejeitada` with a human reason. Use the service-role Supabase client server-side only.

- [ ] **Step 5: Run both test files, verify they pass.**

- [ ] **Step 6: Commit** (`feat: NFC-e ingestion route with dedup and non-SP rejection`).

---

### Task 6: Consult — price history query and GET /api/precos route

**Files:**
- Create: `server/nfce/search.ts`
- Create: `server/api/precos.get.ts`
- Test: `server/nfce/search.test.ts` (integration, against local Supabase)

**Interfaces:**
- Consumes: the schema (Task 4); `saveNota` (Task 5) to seed test data.
- Produces:
  - `searchPrecos(client, q: string): Promise<PrecoResultado[]>` where
    ```ts
    interface PrecoResultado { descricao: string; estabelecimentoRazaoSocial: string; municipio: string; historico: { data: string; valorUnitario: number }[] }
    ```
    Case-insensitive substring match on `observacao_preco.descricao`, grouped by (descricao, estabelecimento), each group's `historico` sorted by `data` ascending.
  - Route `GET /api/precos?q=<termo>` returning `PrecoResultado[]`; empty `q` returns `[]`.

- [ ] **Step 1: Write the failing tests:** seed two notes for the same establishment with "Leite Parmalat" at different dates/prices, plus an unrelated item.

```ts
// searchPrecos(client, "parmalat") returns 1 group with 2 historico points,
//   sorted ascending by data
// search is case-insensitive ("PARMALAT" and "parmalat" match)
// an unrelated term returns []
// empty query returns []
```

- [ ] **Step 2: Run the tests, verify they fail.**

- [ ] **Step 3: Implement** `searchPrecos` and the `GET /api/precos` route.

- [ ] **Step 4: Run the tests, verify they pass.**

- [ ] **Step 5: Commit** (`feat: price-history search route`).

---

### Task 7: Frontend — scan page

**Files:**
- Create: `app/pages/index.vue`
- Create: `app/composables/useQrScanner.ts`

**Interfaces:**
- Consumes: `POST /api/notas` (Task 5).

- [ ] **Step 1:** Integrate a browser QR-reader library (builder's choice) in `useQrScanner.ts` that opens the camera via `getUserMedia` and emits the decoded URL string. Guard for permission denied / no camera with a visible message.

- [ ] **Step 2:** Build `index.vue`: a "escanear nota" button that starts the scanner, POSTs the decoded URL to `/api/notas`, and shows the result — success ("nota registrada, obrigado!"), already-exists ("essa nota já está no banco"), or the rejection reason. Include a text-paste fallback field for a QR URL (for desktop / unreadable camera).

- [ ] **Step 3:** Manually verify end-to-end against local Supabase: paste the spec's real URL, confirm a row appears and the success message shows; paste it again, confirm "já está no banco".

- [ ] **Step 4: Commit** (`feat: scan page with camera QR reader and paste fallback`).

---

### Task 8: Frontend — search page

**Files:**
- Create: `app/pages/buscar.vue`

**Interfaces:**
- Consumes: `GET /api/precos` (Task 6).

- [ ] **Step 1:** Build `buscar.vue`: a search field bound to `/api/precos?q=`, rendering each `PrecoResultado` as a card — product description, establishment + município, and the price history (date → price). Copy must make clear this is price history *per establishment* (not yet cross-store comparison), per the spec's anti-objective.

- [ ] **Step 2:** Add a link between `index.vue` and `buscar.vue` so a user can move between scanning and searching.

- [ ] **Step 3:** Manually verify: after ingesting a couple of notes, searching "leite" shows the establishment and its price points.

- [ ] **Step 4: Commit** (`feat: search page with per-establishment price history`).
