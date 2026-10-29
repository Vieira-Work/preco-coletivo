# Ingestão de NFC-e do RJ via WebView em app iOS

Design — 2026-10-29. Autor: brainstorming com o dono do projeto.
Status: aprovado o rumo; pendente aprovação final deste documento antes do plano.

## Contexto e porquê

O Preço Coletivo coleta preços a partir de QR codes de NFC-e. Hoje é um site
Nuxt: o usuário escaneia/cola o link do QR, o **servidor** busca a página da
Sefaz (`fetchNfceHtml`), parseia (`parseNfcePage`) e salva (`saveNota`).

Isso funciona para **São Paulo**, mas **não para o Rio de Janeiro**. O portal do
RJ (`consultadfe.fazenda.rj.gov.br`) é protegido por **F5 Shape / BIG-IP
bot-defense** (scripts `/TSPD/`). A proteção é adaptativa e multi-sinal —
confirmado em investigação ao vivo (ver `docs/spikes/rj-browser.md` e
`spike/rj-derisk/`):

- Requisição sem User-Agent de navegador → página de bloqueio (HTTP 200).
- `curl`/HTTP puro e o navegador **Arc** (Chromium) → bloqueados.
- **Chrome real** → passou **5/5**, inclusive de um IP já flagado.
- **Safari / WebKit** → passou.

Conclusão medida: o sinal dominante é o **fingerprint do navegador + execução do
JS do desafio**, não a reputação do IP. Buscar do **servidor** é inviável a
longo prazo (IP de datacenter pré-marcado + todas as notas num único IP/perfil
em ritmo de máquina = flag comportamental + corrida armamentista contra um
adversário atualizado). O caminho robusto é buscar a nota **de dentro de um
navegador real, no aparelho do usuário** — que é exatamente o tráfego que o F5
Shape foi feito para liberar.

**Decisão:** o Preço Coletivo vira um **app instalável** (Capacitor por cima do
Nuxt existente) e busca a nota do RJ por uma **WebView (WebKit)** no aparelho. A
plataforma de lançamento é **iOS** (ecossistema do dono; o Mac disponível é
lento para o tooling Android, e não há device Android para testar).

## Objetivos (goals)

- Registrar preços de notas do **RJ** a partir do celular, de forma confiável,
  sem cair no bloqueio do F5 Shape.
- Reaproveitar parser, validação e persistência que já existem.
- Entregar o **Fluxo C** (revisão/consentimento): a tela que popula enquanto a
  nota é extraída, onde o usuário confere, desmarca itens que não quer
  compartilhar, vê que **o CPF não é capturado**, e só então compartilha.
- Manter **SP** funcionando como está.

## Não-objetivos (non-goals)

- **Android** nesta fase (adiado até haver como testar/necessidade).
- Scraping do RJ no servidor / emulação de navegador no servidor.
- Capturar ou armazenar **CPF** (nunca — o parser já não o captura).
- Mudar o fluxo de ingestão de **SP**.

## Anti-objetivos (seria fracasso mesmo "funcionando")

- Fluxo em que o usuário encara um spinner travado, vê a página da Sefaz, ou
  espera parado sem nada para fazer.
- Enviar dados ao servidor **sem consentimento explícito** do usuário.
- Scraping frágil que quebra com volume ou com atualização do F5 Shape.

## Restrições (constraints)

- Motor-alvo: **WKWebView (WebKit)** no iOS. Proxy validado: Safari passa;
  confirmação final no **Simulador iOS** durante o build.
- Mac lento: preferir Simulador iOS / iPhone real; evitar tooling Android.
- F5 Shape é adaptativo: a **detecção da página de bloqueio** continua sendo
  falha dura, mesmo com HTTP 200 (cliente e servidor).
- LGPD: consentimento explícito; sem CPF; o endereço é o da **loja** (dado
  público comercial), não do usuário.
- **Nuxt + Capacitor**: o Capacitor embute um build **estático/SPA** no app
  (`ssr: false`). Logo, a `/api/notas` (que precisa de servidor, com a
  service-role key) fica **hospedada remotamente** e o app a chama por HTTPS; o
  front vai como SPA dentro do app. A arquitetura passa a ser front-no-app +
  API-hospedada, não mais um Nuxt SSR único.

## Risco aceito (consequência, não decisão)

Como a nota do RJ é buscada **no navegador do usuário** e o HTML é enviado ao
backend, um cliente mal-intencionado poderia forjar **preços** dentro de uma
nota de chave válida. O servidor valida que **chave e UF** batem com o QR, mas
não tem como reconferir os valores (é justamente o que o F5 Shape impede do
lado servidor). Para um app de preço colaborativo isso é um risco inerente ao
único caminho viável; fica **aceito e explícito**. Mitigações futuras (reputação
de contribuidor, detecção de outliers) ficam fora do v1.

## O desenho (decidido)

### Arquitetura

- **Capacitor** embrulha o app Nuxt num app iOS nativo; a UI web é reaproveitada.
- Passo **novo**: uma **WKWebView controlada** que busca a nota do RJ.

### Fluxo C (ingestão do RJ)

1. Usuário escaneia o QR no app (reusar `useQrScanner`) ou cola o link.
2. **Checagens instantâneas** (lógica já existente em `handlePostNota` passos
   1-4, de `shared/nfce/chave.ts` — reutilizável no cliente): formato do QR,
   chave de 44 dígitos, estado bate com o portal, nota já existe. QR inválido é
   rejeitado na hora, sem rede.
3. Para **RJ** (chave começa com `33`): abre uma **WKWebView fora da tela** na
   URL do QR reconstruída. O WebKit executa o JS do F5 Shape, o form
   auto-submete, a nota renderiza. O app extrai o HTML renderizado
   (`evaluateJavaScript` → `documentElement.outerHTML`) após detectar que a nota
   carregou (navegou para `resultadoQRCode2.faces`).
   Para **SP** (chave `35`): mantém o fetch **server-side** atual (sem WebView).
4. A **tela de revisão** popula conforme a extração conclui: itens (cada um
   desmarcável), loja (fixa, pública), selo "🔒 sem CPF". Esqueleto enquanto
   carrega.
5. Usuário toca **"Compartilhar preços"** → o app faz `POST /api/notas` com
   `{ qrUrl, html, itensSelecionados }` (RJ) ou `{ qrUrl }` (SP).
6. O backend parseia o `html` com `parseNfcePage`, **valida** que a chave e a UF
   batem com o QR (já feito em `notas.post.ts:108`), e salva **apenas os itens
   selecionados** via `saveNota`. Retorna o status.
7. Tela de confirmação.

### Mudanças no backend

- `POST /api/notas` passa a aceitar um `html` opcional (pré-buscado pelo
  cliente) e a seleção de itens. Com `html` presente: pula `fetchNfceHtml`,
  parseia o `html` fornecido e valida. **Fronteira de confiança:** o cliente
  pode mandar HTML forjado — por isso a validação de que a chave/UF retornadas
  batem com o QR enviado é obrigatória e já existe; manter e cobrir com teste.
- `saveNota` passa a persistir só os itens selecionados (e `observacao_preco` só
  para esses).
- Caminho de **SP** (fetch no servidor) permanece inalterado.

### Detalhe da WebView escondida

A WKWebView é instanciada mas fica **fora da tela** (o usuário vê a tela de
revisão, não a Sefaz). Ela precisa continuar "ativa em primeiro plano" o
suficiente para o WebKit rodar o JS normalmente. **Validar no Simulador** que a
versão fora da tela ainda passa no F5 Shape; se não passar, o fallback é uma
WebView de 1px ou brevemente visível.

## O que fica a cargo de quem implementar

- **Setup do Capacitor** (plataforma iOS, config, pipeline de build).
- **Plugin da WebView controlada**: avaliar `@capacitor/inappbrowser` (pode não
  permitir ler o conteúdo da página) vs. um **plugin nativo WKWebView próprio**
  ou de comunidade que permita `evaluateJavaScript` e leitura do DOM. **Este é o
  principal desconhecido técnico — resolver com um spike no Simulador logo no
  começo**, pois confirma de uma vez (a) WKWebView passa no F5 Shape e (b)
  fora-da-tela passa.
- **Gatilho de extração**: como saber que a nota terminou de renderizar
  (esperar o seletor / a navegação para `resultadoQRCode2.faces`) antes de ler o
  HTML; timeout e detecção da página de bloqueio também no cliente.
- **Pré-checagens instantâneas**: as puras (formato, chave, estado) rodam no
  cliente com `chave.ts` (está em `shared/`). O **dedup** (`notaExists`) usa a
  service-role e é server-only → fazer via endpoint leve ou deixar o próprio
  `POST /api/notas` devolver `ja_existe`. Decisão minha: dedup no servidor (não
  bloqueia a tela de revisão).
- **Identidade dos itens**: o cliente manda os **índices** a excluir; o servidor
  re-parseia o mesmo HTML (ordem determinística) e descarta esses índices.
  Decisão minha.
- **Tela de revisão** (Vue): estado dos toggles de item, esqueleto de
  carregamento, estados de erro/timeout, caso `ja_existe`.
- **Fila/offline** (opcional; não exigido no v1).
- **Testes**: Simulador iOS para o fetch e a confirmação do fora-da-tela; iPhone
  real para a confirmação final com IP de operadora; vitest para o novo caminho
  "html fornecido" no backend.

## Decisões que tomei por você (confirme se alguma incomoda)

- Backend recebe **HTML cru** e parseia no servidor (parser/validação num lugar
  só) em vez de confiar em dados já parseados pelo cliente.
- Item desmarcado = **não salvo** (nem o preço entra na base).
- **SP continua server-side**; só RJ usa WebView.
- WebView **fora da tela** (não visível), a confirmar no Simulador.
- Lançamento **iOS**; Android adiado.
