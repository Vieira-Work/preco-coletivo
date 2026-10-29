# Spike de de-risco — RJ no cliente (descartável)

Mede, **do seu IP residencial** (que se parece com o do celular), qual caminho de
captura do RJ sobrevive ao anti-bot F5 Shape. Não entra no app; é prova de
conceito. Não escreve no banco nem guarda HTML.

Rode **na sua máquina** (não adianta no sandbox/servidor — IP errado).

## 1. HTTP puro (= curl = HTTP nativo do Capacitor)

Sem navegador, sem fingerprint. Hipótese: no seu IP isso **bloqueia** (seu curl já bloqueou).

```sh
node spike/rj-derisk/http-flow.mjs '<URL ORIGINAL DO QR DO RJ>' 5 3000
```

## 2. WebView / navegador real (= WebView do app Capacitor)

Chrome real executa o JS do F5 Shape. Hipótese: **passa** (seu Chrome passou).
Abre janelas visíveis de propósito — é o modo que funciona.

```sh
npm i -D playwright          # usa o Chrome já instalado; não baixa browser
node spike/rj-derisk/webview-flow.mjs '<URL ORIGINAL DO QR DO RJ>' 5 3000
npm rm playwright            # opcional, limpa depois
```

## Como ler o resultado

Cada tentativa imprime `NOTA_OK`, `BLOQUEIO`, `FORM_JSF` ou `ERRO`, mais um resumo.

O que cada cenário significa pra decisão:

| HTTP puro | WebView | Leitura |
| --- | --- | --- |
| passa estável | — | HTTP nativo do Capacitor basta (mais simples) |
| bloqueia | passa estável | precisa da **WebView** no app (mais robusto) |
| bloqueia | bloqueia/instável | nem WebView resolve nesse IP — repensar (device real, outra origem) |

Use a **URL original do QR** (o `chave|versão|...|hash`), não o link que aparece
na barra depois de acessar (aquele é amarrado à sessão e não reaproveita).
