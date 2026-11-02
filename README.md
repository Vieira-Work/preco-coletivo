# Preço Coletivo

Banco de dados colaborativo de preços de NFC-e de São Paulo e do Rio de Janeiro. O usuário escaneia o QR code de uma nota fiscal eletrônica SP → o servidor raspa a página da Sefaz → os preços são armazenados de forma anônima (sem CPF do comprador). A Fase 2 prevê normalização de produtos por IA para comparar preços entre estabelecimentos.

## Setup

```bash
npm install
supabase start          # sobe o Supabase local (Docker)
supabase db reset       # aplica as migrations
```

Copie as variáveis do `supabase status` para um arquivo `.env` na raiz:

```
SUPABASE_URL=<Project URL do supabase status>
SUPABASE_SERVICE_KEY=<Secret do supabase status>
```

(Veja `.env.example` para o formato esperado.)

## Executar

```bash
npm run dev
```

## Testes

A suíte é **duas camadas**:

**Testes unitários** (sem dependências externas — rodam em qualquer máquina):
```bash
npx vitest run
```
Cobrem: validação de chave, parser NFC-e, statusMessage, formatação de moeda/data.

**Testes de integração** (exigem Supabase local rodando + variáveis de ambiente):
```bash
SUPABASE_URL=http://127.0.0.1:<porta> SUPABASE_SERVICE_KEY=<chave> \
  npx vitest run server/nfce/repository.test.ts server/api/notas.test.ts server/nfce/search.test.ts
```
Cobrem: repositório (insert/dedup/CPF), rota POST /api/notas e busca de preços.

## Segurança

Uma service key do Supabase local de desenvolvimento foi acidentalmente comitada no início do histórico do git e removida posteriormente. Se este repositório for publicado em algum remote, **rotacione a chave antes do push** (Dashboard Supabase → Project Settings → API → Regenerate).

### NFC-e do Rio de Janeiro

O envio aceita o QR code original de `consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=...`, além de SP. O endereço de resultado com `cid=1` depende da sessão e não substitui o QR code. A consulta preserva cookies em redirecionamentos no mesmo portal.

O app iOS consulta notas do RJ por WKWebView e apresenta os itens para revisão antes do compartilhamento. O backend recebe o HTML, valida a chave e a UF e salva os itens selecionados. SP continua com consulta pelo servidor.

A exploração oferece mapas dos 645 municípios de SP e dos 92 municípios do RJ, com seleção de estado. A API retorna a UF de cada estabelecimento; contagens, lista e filtros municipais respeitam o estado selecionado.
