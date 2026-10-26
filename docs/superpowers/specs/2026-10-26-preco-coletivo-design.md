# Preço Coletivo — Documento de Design

**Data:** 2026-10-26
**Nome de trabalho:** Preço Coletivo (pode ser renomeado)
**Status:** desenho aprovado pendente

---

## Intenção e o porquê

Hoje não existe uma ferramenta pública onde um cidadão comum consiga responder
"onde essa caixa de leite Parmalat está mais barata?" e "quanto o preço dela
subiu no último ano?". Toda vez que alguém compra algo no Brasil, a nota fiscal
(NFC-e) é enviada à Fazenda — mas o cidadão não tem acesso a esses dados.

A sacada é que a **própria pessoa** tem acesso à sua nota, via o QR code impresso
nela. Se cada consumidor escanear voluntariamente o QR da sua compra e doar
aquela informação (preço, produto, estabelecimento, endereço, data), nasce um
banco de dados **colaborativo** de preços — alimentado de baixo pra cima,
pela população, sem depender de nenhum acesso oficial.

Com massa de dados suficiente, qualquer pessoa pode consultar o preço de um
produto por local e ao longo do tempo, ver onde está barato e onde está caro,
e acompanhar estatísticas de variação. No longo prazo, dá pra cruzar com dados
macroeconômicos (dólar, diesel) pra explicar os movimentos de preço.

## Objetivos

- Permitir que qualquer pessoa, pelo celular, **escaneie o QR code de uma NFC-e
  de São Paulo** e envie os dados daquela compra pro banco, sem precisar de conta.
- **Anonimizar na entrada:** o CPF do consumidor aparece na página da Sefaz e
  **nunca** deve ser gravado. Guardamos só produto, preço, estabelecimento,
  endereço e data.
- Permitir que qualquer pessoa, sem login, **consulte** preços: buscar um produto
  e ver o histórico de preço por estabelecimento ao longo do tempo.
- Montar a fundação de dados de forma que a camada de IA (fase 2) possa ser
  acoplada depois sem retrabalho estrutural.

## Não-objetivos (fora de escopo nesta fase)

- Outros estados além de São Paulo (a arquitetura deve prever múltiplos estados,
  mas só SP é implementado agora).
- A camada de IA que normaliza/casa produtos entre lojas diferentes (é a **fase 2**).
- Cruzamento com dados macroeconômicos (dólar, diesel) — visão de longo prazo.
- Mapa / geolocalização dos estabelecimentos (fase 1 guarda endereço em texto).
- Qualquer tipo de conta de usuário, perfil, gamificação ou ranking de contribuidores.
- App nativo (iOS/Android). É um web app responsivo que usa a câmera pelo navegador.

## Anti-objetivos (o que seria fracasso mesmo "funcionando")

- Gravar ou expor qualquer dado que identifique **quem** fez a compra (CPF, nome).
  Se isso vazar pro banco, o projeto falhou, por mais que a busca funcione.
- Contabilizar a mesma nota várias vezes, inflando ou distorcendo o histórico de
  preço (precisa de deduplicação confiável).
- Prometer na interface uma comparação "mesmo produto entre lojas" que a fase 1
  ainda não entrega bem — a UI não deve enganar o usuário sobre o que o dado
  realmente permite nesta fase.

## Restrições

- **Stack:** Nuxt 4 + Supabase (Postgres), o mesmo ecossistema que o autor já usa.
  Arquitetura de camadas estrita, no padrão dos outros projetos dele.
- **CORS da Sefaz:** a página pública de consulta da NFC-e de SP
  (`nfce.fazenda.sp.gov.br`) não libera `fetch` direto do navegador. A raspagem
  **tem que** rodar no servidor (rota server do Nitro, ou edge function Supabase).
- **Fonte dos dados:** exclusivamente a página pública de consulta do QR code.
  Não há acesso ao XML da nota (exigiria certificado/manifestação do destinatário).
  Então os nomes de produto vêm **abreviados e no padrão de cada loja** ("Leite
  Parmalat UHT 1"), e o código que aparece é o **código interno da loja**, não o
  código de barras universal (GTIN/EAN). Não existe chave confiável de produto
  entre lojas — por isso a normalização precisa de IA (fase 2).
- **Dados voluntários e ruidosos:** o volume e a qualidade dependem de quantas
  pessoas contribuem. O sistema precisa ser robusto a notas malformadas, duplicadas
  e a estabelecimentos/produtos escritos de formas inconsistentes.

## Formato do QR code da NFC-e de SP (verificado)

A URL do QR aponta pra:
`https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=<param>`

O parâmetro `p` é composto por campos separados por `|`. O primeiro campo são os
**44 dígitos da chave de acesso** da nota (ex.: `35261003843785000233652020000916541001718311`),
seguido de versão, ambiente, e um hash. A chave de acesso é a identidade única da
nota — **é ela que usamos pra deduplicar**.

Uma raspagem de teste dessa página retornou, de forma limpa, todos os campos que
precisamos:

- Estabelecimento: razão social + CNPJ
- Endereço completo (rua, número, bairro, município, UF)
- Lista de itens: descrição, código interno, quantidade, unidade, valor unitário,
  valor total
- Total da nota, descontos, data/hora, forma de pagamento
- (E o CPF do consumidor, que descartamos)

## As decisões de "como" já tomadas

Decididas em conversa com o autor:

1. **Web app Nuxt 4 + Supabase**, responsivo, câmera via navegador.
2. **São Paulo primeiro**, mas o modelo de dados prevê o campo `uf`/estado pra
   crescer depois.
3. **Fase 1 = esqueleto sem IA:** escanear → raspar HTML cru → parsear → gravar →
   consultar histórico por estabelecimento. **Fase 2 = IA** normalizando produtos
   pra viabilizar comparação entre lojas.
4. **Sem login** nem pra consultar nem pra enviar.
5. **CPF nunca é gravado.**
6. **Deduplicação pela chave de acesso** (44 dígitos).
7. **Raspagem no servidor**, não no cliente (restrição de CORS).
8. **Endereço em texto** na fase 1; mapa/geo depois.

Decisões menores tomadas por mim (builder), marcadas como minhas e abertas a
correção:

- A UI de consulta mostra, por padrão, histórico **por estabelecimento** e por
  **descrição de produto como ela veio da loja**, deixando claro que a comparação
  entre lojas melhora na fase 2.
- O parser da fase 1 é um **parser de HTML determinístico** (sem IA) escrito pra o
  layout atual da página de SP; a IA entra só na fase 2. Se o layout mudar, o
  parser quebra de forma visível (erro), em vez de gravar lixo silenciosamente.
- O endereço e o estabelecimento são guardados **por CNPJ** (um estabelecimento =
  um CNPJ), que é a chave estável e confiável para agrupar preços por local.
- Produtos na fase 1 são guardados **por (CNPJ do estabelecimento + código interno
  + descrição)**, já que não há chave universal; a entidade "produto canônico"
  entre lojas nasce na fase 2.

## O que fica a cargo do builder

- Modelagem exata das tabelas no Supabase (estabelecimentos, notas, itens,
  observações de preço) e as policies de RLS (tudo leitura pública; escrita via a
  rota server de ingestão).
- Escolha da biblioteca de leitura de QR no navegador e o fluxo de câmera.
- Como a rota server busca e parseia a página da Sefaz (a página é ASP.NET
  WebForms; avaliar se precisa de headers/sessão).
- Tratamento de erros e feedback ao usuário (nota já cadastrada, nota de outro
  estado, página fora do ar, QR ilegível).
- Layout e identidade visual do app.
- Estrutura de testes.

## Fases

- **Fase 1 (este design):** scan → raspa SP → grava anonimizado e deduplicado →
  consulta de histórico por estabelecimento.
- **Fase 2 (futuro, fora deste design):** IA normaliza descrições em produtos
  canônicos → comparação de preço do mesmo produto entre lojas → estatísticas de
  variação no tempo.
- **Fase 3+ (visão):** outros estados, mapa/geo, cruzamento com dados macro.

## Resolução da checagem do builder

Pontos levantados na revisão e como foram resolvidos (decisões do builder salvo
indicação; abertas a correção do autor):

1. **Risco nº 1 — CAPTCHA/sessão na página da Sefaz.** A página de consulta por
   QR (`ConsultaQRCode.aspx?p=...`) retornou a nota completa num teste real, sem
   barreira — diferente da consulta manual por chave, que historicamente pede
   CAPTCHA. **É o único risco que pode mudar a arquitetura de ingestão.** Por isso
   a primeira tarefa do plano de implementação é um *spike* que confirma, com
   algumas notas reais, que o GET direto no link do QR devolve a lista de itens
   sem CAPTCHA/sessão. Se aparecer barreira, a ingestão muda (ex.: o HTML vir da
   página já renderizada no celular do usuário). Não é decisão do autor — é
   verificação técnica que o plano faz logo de cara.

2. **Deduplicação e imutabilidade da nota.** Reenvio da mesma chave de acesso =
   operação idempotente, sem recontar, com mensagem amigável "essa nota já está no
   banco". Na fase 1 a nota é tratada como **imutável**; cancelamento/correção de
   NFC-e fica para fase futura (coluna de status reservada, não implementada).

3. **Grão do dado de preço (extensibilidade p/ fase 2).** Haverá uma tabela
   `observacao_preco` **desacoplada** do item bruto da nota, com um
   `produto_canonico_id` anulável reservado para a fase 2. Assim a IA de
   normalização entra sem migração destrutiva — atende o objetivo de "fase 2 sem
   retrabalho estrutural". Normalização de quantidade/unidade é guardada crua na
   fase 1 e tratada na fase 2.

4. **Postura legal / republicação.** Já decidido pelo autor na concepção: a doação
   é **voluntária** e **anonimizada** (CPF descartado), e os dados do
   estabelecimento (CNPJ, razão social, endereço) são públicos. Sobre carga na
   Sefaz: ingestão síncrona no envio na fase 1, com cache por chave de acesso para
   não re-raspar; se houver sinal de bloqueio por volume, migrar para fila
   assíncrona (decisão do builder, deferida até ter volume).

5. **Rejeição de nota de outro estado.** Feita **antes** de raspar, lendo o prefixo
   da chave de acesso (dígitos 1–2 = código da UF; `35` = SP). Barato e serve de
   costura para o crescimento multi-estado. A coluna `uf` tem a chave como fonte
   da verdade.
