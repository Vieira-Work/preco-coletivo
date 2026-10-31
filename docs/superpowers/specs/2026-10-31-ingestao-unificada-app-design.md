# Ingestão unificada de NFC-e via WebView (app-only)

Data: 2026-10-31
Status: aprovado para planejamento

## Intenção e o porquê

Hoje o fluxo de **enviar nota** tem dois formatos divergentes, não só "quem
busca a nota":

- **RJ:** a WebView nativa (plugin Capacitor `RjIngest`) busca o HTML da SEFAZ →
  o cliente parseia → mostra `RevisaoNota` (usuário confere a loja, desmarca
  itens, vê o aviso de CPF) → envia pro servidor `html` + `itensExcluidos`.
- **SP:** `useNotaIngest` devolve só o `qrUrl` → o cliente envia **direto**, e o
  servidor busca a nota com `fetchNfceHtml` (um GET server-side, frágil). **Sem
  tela de revisão, sem desmarcar item — envia tudo às cegas.**

O custo disso é de manutenção: o RJ virou o fluxo completo
(buscar → parsear → **revisar** → enviar) e o SP ficou num atalho. Toda feature
nova que mexe em revisão/envio nasce só num dos lados, e a paridade precisa ser
pedida manualmente a cada mudança.

Além do incômodo de manutenção, o GET server-side do SP é intrinsecamente frágil
contra bot-defense (ver `memory/rj-sefaz-antibot.md`): se a SEFAZ-SP um dia
adotar proteção parecida com a do RJ (F5 Shape), o caminho do SP quebra e exige
retrabalho. Unificar na WebView (Chrome/WKWebView real do usuário, IP
residencial) elimina esse risco por construção.

A decisão de produto que destrava o desenho: **ingestão de nota será só pelo
app** (o QR está no cupom físico — é atividade de celular). Um site no navegador
comum **não consegue** buscar a página da SEFAZ via JS por causa do CORS /
same-origin policy (vale pra `fetch`, iframe, tudo), então ingestão web exigiria
extensão de navegador ou app desktop — custo alto para um caso de uso raro, fora
de escopo.

## Objetivos

1. **Um fluxo só de ingestão para todos os estados:**
   `WebView busca HTML → cliente parseia (só para a tela de revisão) →
   RevisaoNota → envia html + itensExcluidos → servidor parseia e grava`.
2. **SP ganha a tela de revisão** (desmarcar itens, conferir loja) como
   consequência natural da unificação.
3. **Remover o fetch server-side da SEFAZ** (`fetchNfceHtml` e a detecção
   `SEFAZ_IP_BLOCKED`): o cliente sempre manda o `html`, então o servidor nunca
   mais faz GET na SEFAZ.
4. **Qualquer estado novo (ou o SP bloqueando curl) funciona sem tocar no
   servidor** — basta o portal retornar a nota num GET que a WebView carrega.
5. **SP validado em device/simulador** carregando uma nota real de SP pela
   WebView, até gravar com sucesso. É parte do "pronto" (ver "Verificação").

## Não-objetivos

- Ingestão de nota pelo navegador/site web (CORS inviabiliza sem extensão/app
  desktop). Fora de escopo.
- UX específica de "site web" — link de download, esconder a seção de contribuir
  no navegador etc. **No momento o projeto inteiro é tratado como "o app"**; a
  ideia de um front web separado fica para depois. **Decidido:** no navegador a
  seção de contribuir vai simplesmente parar de funcionar (o plugin nativo não
  existe lá) — **sem** mensagem de fallback "use o app" por agora. Aceito como
  regressão temporária enquanto tudo é "o app".
- Renomear o plugin `RjIngest` (mexeria no `jsName` do Swift sem ganho real
  agora) — ver "Decisões do builder".
- Implementação nativa Android — ver "Pendências conhecidas".

## Anti-objetivos (o que tornaria isto um fracasso mesmo "funcionando")

- **Afrouxar o trust model.** O servidor **deve continuar** re-parseando o HTML
  recebido e validando `chaveAcesso` + UF (`notas.post.ts` hoje faz isso na
  etapa 6, linha ~124). O parse no cliente é **só para montar a tela de
  revisão**; a fonte da verdade continua sendo o servidor. Nada de confiar em
  dados de preço enviados prontos pelo cliente.
- **Regressão silenciosa do SP.** Dois pontos de falha, ambos a confirmar no
  simulador antes de considerar pronto:
  1. **Heurística de "nota carregou" no Swift.** `RjIngestPlugin.swift` (linha
     ~68) só resolve quando o `innerText` da página contém **exatamente**
     `"Chave de acesso"` **e** `"CNPJ"` (case-sensitive, tunado pro RJ). Se a
     página de SP não tiver essas duas strings exatas, o plugin **nunca
     resolve e estoura `TIMEOUT`** — SP quebrado sem erro óbvio.
  2. **Parse do `outerHTML` pós-JS.** A WebView devolve `outerHTML` depois da
     execução de JS/mutação de DOM, que pode diferir do HTML cru que o
     `fetchNfceHtml` trazia. `parseNfcePage` precisa parsear esse HTML da SP.
- Deixar código morto do caminho antigo (ex.: `fetchNfceHtml` sem uso,
  mensagens de `SEFAZ_IP_BLOCKED`) — a unificação precisa remover, não só
  desviar.

## Restrições

- **Capacitor + Nuxt SPA.** A WebView (`RjIngest`) é plugin nativo do Capacitor;
  só existe no app empacotado.
- **Trust model atual (preservar):** cliente envia `html` cru; servidor parseia
  (`parseNfcePage`, compartilhado em `#shared/nfce/parse`) e valida chave/UF.
- **`parseNfcePage` é compartilhado e já parseia os dois estados** — o servidor
  parseia SP hoje; o cliente parseia RJ hoje. Mesma função.
- **`fetchNfceHtml` só é usado por `notas.post.ts` e por testes** — nenhum outro
  código de produção depende dele (verificado por grep em 2026-10-31).

## O "como" já decidido

### Cliente — `app/composables/useNotaIngest.ts`
- Remover o galho `if (uf === 'SP') return { uf:'SP', qrUrl }`.
- Sempre: `RjIngest.fetchNota({ qrUrl })` → `parseNfcePage(html)` → retornar um
  único formato. `IngestResult` deixa de ser união discriminada por UF; vira um
  formato só (ex.: `{ uf, qrUrl, html, data }`). A `uf` continua derivada da
  chave só para exibição.

### Cliente — `app/pages/index.vue`
- `submitUrl`: remover o galho `if (result.uf === 'RJ') { revisao = result } else
  { enviar(trimmed) }`. **Todo estado** seta `revisao.value = result` e segue
  pela `RevisaoNota`.
- O tipo do ref `revisao` deixa de ser `Extract<IngestResult, { uf: 'RJ' }>` —
  passa a ser o `IngestResult` unificado.
- `onCompartilhar` continua chamando `enviar(qrUrl, html, itensExcluidos)` para
  todos.

### Servidor — `server/api/notas.post.ts`
- `html` passa a ser **obrigatório**. Remover o `else` que chama
  `fetchNfceHtml(qrUrl)` e toda a mensagem associada a `SEFAZ_IP_BLOCKED`.
- Se `html` vier ausente/vazio → `rejeitada` com motivo claro (caso de cliente
  desatualizado / request malformado).
- Manter intactas as etapas de validação (extractQrParam, chave, matchesQrState,
  notaExists), a detecção de página de bloqueio no HTML recebido, o re-parse, a
  validação chave/UF e o `filterItens` por `itensExcluidos`.
- Atualizar o docstring do cabeçalho (a etapa 5 "fetchNfceHtml — scrapes Sefaz
  page" deixa de existir).

### Servidor — `server/nfce/repository.ts`
- Remover `fetchNfceHtml` e a lógica de `SEFAZ_IP_BLOCKED`.

### Testes
- `server/nfce/fetch.test.ts` — cobre só `fetchNfceHtml`; o arquivo sai inteiro.
- `server/api/notas.test.ts`, `notas-html.test.ts`, `notas-rj.test.ts` — migrar
  para o modelo "html sempre presente"; remover asserts sobre `fetchNfceHtml`
  ser (ou não) chamado e sobre o caminho de fetch server-side.
- `app/composables/useNotaIngest` e `app/capacitor/rj-ingest.test.ts` — ajustar
  para o formato único de `IngestResult`.
- Cobrir o novo comportamento: SP agora também passa pela `RevisaoNota` e envia
  `html`; servidor rejeita quando `html` ausente.

### Comentários / cópia
- Atualizar comentários que dizem "RJ via WebView / SP server-side" para
  refletir o fluxo único (ex.: docstring de `useNotaIngest`, comentário do ref
  `revisao` em `index.vue`).
- O comentário do plugin `rj-ingest.ts` que fala em "SEFAZ-RJ" pode ser
  generalizado (sem renomear o símbolo).

## Decisões do builder (minhas, já tomadas — corrigir se discordar)

- **Não renomear `RjIngest`.** Renomear mexeria no `jsName` casado com o lado
  Swift e dá churn nativo sem ganho funcional agora. Mantém o símbolo; só
  generaliza os comentários.
- Mensagens de erro ao usuário quando a WebView falha (`SEFAZ_BLOCKED` /
  `TIMEOUT`) já existem em `index.vue::mensagemErroIngest` e valem para todos os
  estados — reaproveitar, não recriar.
- **Manter a detecção de página de bloqueio no servidor** (regex sobre o `html`
  recebido) como defesa em profundidade, mesmo com o plugin já rejeitando o
  bloqueio antes. Custa pouco e protege contra cliente desatualizado.

## Verificação (parte do "pronto")

- **Automático:** suíte de testes verde no novo modelo "html sempre presente"
  (cliente, servidor, parse).
- **Manual, no simulador iOS** (suficiente: SP não tem bot-defense, o WKWebView
  do simulador usa a rede residencial do Mac e renderiza a página de SP igual a
  um device): carregar uma nota **real de SP** pela WebView, passar pela
  `RevisaoNota` e **gravar com sucesso**. Se a heurística do Swift não resolver
  (TIMEOUT), ajustar a detecção em `RjIngestPlugin.swift` para servir aos dois
  estados e testar de novo. O RJ **não** precisa ser re-validado no simulador
  (F5 Shape é sensível a fingerprint/IP; o RJ já funciona em device).

## Pendências conhecidas (não bloqueiam)

- **Android.** O plugin nativo hoje só tem iOS/Swift. A camada TS/fluxo é
  agnóstica, então o Android é "escrever o lado nativo equivalente" quando for a
  hora — sem retrabalho no fluxo desta mudança.
- **UX de web separado / link de download.** Quando/se o site virar um front
  próprio, decidir o que a seção de contribuir faz no navegador. Fora de escopo
  agora.

## O que fica a cargo do builder

- Forma exata do `IngestResult` unificado e dos tipos derivados.
- Texto exato do motivo de rejeição quando `html` está ausente.
- Organização dos testes (quais casos migram, quais viram novos arquivos).
- Qualquer ajuste pequeno de cópia/comentário coerente com o fluxo único.
