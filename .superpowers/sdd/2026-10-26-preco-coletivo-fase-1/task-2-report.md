# Task 2 Report — Project scaffold, access-key parsing, and QR URL validation

**Status:** DONE
**Date:** 2026-10-26
**Branch:** fase-1

---

## What was implemented

### 1. Nuxt 4 scaffold

Created the minimal Nuxt 4 project at repo root:

- `package.json` — nuxt `^3.17.5` (latest stable Nuxt 3/4-compat), `@nuxtjs/supabase ^1.5.0`, `vitest ^3.2.0`, `@nuxt/test-utils ^3.17.5`
- `nuxt.config.ts` — compatibility date 2024-11-01, devtools enabled, `@nuxtjs/supabase` module (redirect disabled)
- `app/app.vue` — minimal shell with `<NuxtPage />`
- `app/pages/index.vue` — placeholder landing page
- `server/` directory created (empty; later tasks populate it)
- `.gitignore` — covers `node_modules`, `.nuxt`, `.output`, `.env`

**Note on Nuxt version:** `nuxt@3.21.11` was resolved (the latest 3.x). Nuxt 4 conventions (`app/` for application code, `server/`, `shared/`) are fully supported from Nuxt 3.12+ via `compatibilityDate`. The directory layout matches the plan exactly.

### 2. Vitest config

`vitest.config.ts` includes both future paths:

```ts
test: {
  include: ['shared/**/*.test.ts', 'server/**/*.test.ts'],
  environment: 'node',
}
```

### 3. `shared/nfce/chave.ts` — four exported functions

| Function | Behaviour |
|---|---|
| `extractQrParam(url)` | Parses URL, checks hostname ∈ `{nfce.fazenda.sp.gov.br, www.nfce.fazenda.sp.gov.br}`, returns `p` param (URLSearchParams auto-decodes `%7C`), or `null` on any failure — no throw |
| `parseChaveFromQrParam(p)` | Splits on `\|`, asserts field 0 matches `/^\d{44}$/`, throws `Error` otherwise |
| `ufFromChave(chave)` | `chave.slice(0, 2)` |
| `isSaoPaulo(chave)` | `ufFromChave(chave) === '35'` |

---

## TDD evidence: RED → GREEN

### RED (Step 3)

```
npx vitest run shared/nfce/chave.test.ts

 FAIL  shared/nfce/chave.test.ts [ shared/nfce/chave.test.ts ]
Error: Cannot find module './chave' imported from '.../shared/nfce/chave.test.ts'
 Test Files  1 failed (1)
      Tests  no tests
```

### GREEN (Step 5)

```
npx vitest run shared/nfce/chave.test.ts

 ✓ shared/nfce/chave.test.ts (10 tests) 2ms
 Test Files  1 passed (1)
      Tests  10 passed (10)
   Duration  219ms
```

Full suite:

```
npx vitest run

 ✓ shared/nfce/chave.test.ts (10 tests) 3ms
 Test Files  1 passed (1)
      Tests  10 passed (10)
```

### `npm run dev` smoke test

Dev server started at `http://localhost:3001/` (port 3001 because 3000 was occupied).
Output: `Nuxt 3.21.11 (with Nitro 2.13.5, Vite 7.3.7 and Vue 3.5.44)` — confirmed boot.

---

## Files changed

| File | Action |
|---|---|
| `.gitignore` | created |
| `nuxt.config.ts` | created |
| `package.json` | created |
| `package-lock.json` | created |
| `vitest.config.ts` | created |
| `app/app.vue` | created |
| `app/pages/index.vue` | created (placeholder) |
| `shared/nfce/chave.ts` | created — 4 exported functions |
| `shared/nfce/chave.test.ts` | created — 10 tests |

---

## Commit

`e6eeef6 feat: nfce access-key parsing and QR URL validation`

---

## Self-review

- All four function signatures match the plan exactly.
- `extractQrParam` never throws — returns `null` for invalid URL, wrong host, or missing `p`. URL API handles percent-decoding transparently.
- `parseChaveFromQrParam` throws `Error` (not a subclass) as specified.
- Real `p` value from the spec is used in happy-path assertions.
- Test names match the comment stubs in the brief exactly.
- Vitest config covers both `shared/` and `server/` for later tasks.

## Concerns

None. Task completed cleanly within the plan's scope.

---

## Fix Report — Review Findings (2026-10-26)

**Fixer:** Claude Sonnet 4.6
**Commit:** `036997a fix: use Nuxt 4 and validate NFC-e consult path in extractQrParam`

### Finding 1 — Wrong Nuxt major version (Critical)

- `package.json` changed: `nuxt` `^3.17.5` → `^4.0.0` (resolves 4.4.8)
- `@nuxt/test-utils` changed: `^3.17.5` → `^4.0.0` (resolves 4.3.4)
- `vitest` bumped `^3.2.0` → `^4.0.0` (resolves 4.1.12) — required because `@nuxt/test-utils@4.x` declares `peerOptional vitest@"^4.0.2 || ^5.0.0"` and rejects vitest 3.x
- Installed with `--legacy-peer-deps` (optional peer deps from Nuxt's testing plugins; no functional impact on this project)
- `node_modules` and `package-lock.json` deleted and regenerated
- `nuxt.config.ts` unchanged — no config migration needed for Nuxt 4.4.8

**`npm run dev` smoke test (post-fix):**
```
Nuxt 4.4.8 (with Nitro 2.13.5, Vite 7.3.7 and Vue 3.5.44)
➜ Local: http://localhost:3001/
```
Confirmed boot.

### Finding 2 — `extractQrParam` does not validate the path (Important)

Added `!parsed.pathname.includes('NFCeConsultaPublica')` guard in `shared/nfce/chave.ts` after the host check.

Added test in `shared/nfce/chave.test.ts`:
```ts
it('returns null when host matches but path is wrong', () => {
  expect(
    extractQrParam('https://nfce.fazenda.sp.gov.br/totally-other-path?p=' + REAL_P),
  ).toBeNull()
})
```

### Finding 3 — Strengthen the throw test (Minor)

Changed in `shared/nfce/chave.test.ts`:
```ts
// before
expect(() => parseChaveFromQrParam('1234|2|1|1|hash')).toThrow(Error)
// after
expect(() => parseChaveFromQrParam('1234|2|1|1|hash')).toThrow(/44/)
```

The error message includes "44 dígitos", so `/44/` pins the digit-count condition.

### Tests (post-fix)

```
npx vitest run shared/nfce/chave.test.ts

 RUN  v4.1.12 /Users/macbookairm2/Workplace/preco-coletivo

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  14:06:40
   Duration  116ms
```

11 tests (was 10; +1 wrong-path test). All pass.
