# Build e run do app iOS (Capacitor)

Pré-requisitos: Xcode + simulador iOS compatível (ver `docs/spikes/rj-browser.md`
para o contexto do gate). Node 22, Capacitor 8 (SPM, sem CocoaPods).

## Gerar a SPA e copiar para o iOS

```sh
# apiBase: no simulador, http://localhost:3000 alcança o `npm run dev` do Mac.
# Em produção, aponte para a API hospedada.
NUXT_PUBLIC_API_BASE=http://localhost:3000 npm run generate:app
npx cap copy ios
```

Isso gera a SPA em `.output/public` (webDir do Capacitor) e copia para
`ios/App/App/public`.

## Rodar

```sh
# Em um terminal, suba a API local (o app a chama via apiBase):
npm run dev

# Em outro, abra o Xcode:
npx cap open ios
```

No Xcode: selecione um **simulador** compatível → ▶ Run. O app carrega a UI do
Nuxt (não o placeholder). Um scan de QR do RJ deve percorrer
scan → tela de revisão → "Compartilhar" → confirmação.

## Pendências conhecidas

- **Target membership**: ao adicionar `RjIngestPlugin.swift`, confirme que ele
  está no target "App" (File inspector → Target Membership). O projeto do
  Capacitor lista arquivos explicitamente; um `.swift` novo pode não entrar só
  por estar na pasta.
- **IP de operadora (4G)**: o gate foi validado no IP wi-fi do simulador.
  Confirmar em device real exige um Xcode compatível com o iOS do aparelho.
