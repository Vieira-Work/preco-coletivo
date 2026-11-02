# Redesign — Preço Coletivo

Skills: redesign-existing-projects (auditoria e implementação) e imagegen-frontend-mobile (conceitos de telas). Imagens geradas com a ferramenta integrada de geração de imagens.

## Direção

Papel claro, verde profundo, acento lima suave, Manrope e DM Sans locais. Nota fiscal como elemento visual central. Site dedicado à consulta e apresentação; app dedicado à contribuição, com consulta também disponível. Os conceitos são referências de direção, não capturas da implementação.

- `mobile-contribute.png`: conceito de contribuição.
- `mobile-search.png`: conceito de consulta.
- `web-*.png` e `app-mobile*.png`: capturas da implementação.

## Prompts finais

### Contribuição

Create a premium mobile UI concept for Brazilian grocery price community app 'preço coletivo'. ONE single large readable iPhone home screen inside subtle black phone frame, centered equal margins on warm off-white background. Native utility, not website. Palette warm paper #f7f6ef, forest #183f32, pale lime #dcebb4. Typography Manrope rounded strong headings, DM Sans body. Screen: tiny brand at top, small 'São Paulo e Rio de Janeiro' location; large heading 'Cada nota conta.' and subtitle 'Compartilhe sua compra. Ajude todo mundo.'; dominant deep forest green tactile matte panel with tasteful illustration of cream receipt and scan corner brackets, label 'Contribuir com uma nota', supporting 'Aponte para o QR code da nota fiscal', large lime button 'Abrir câmera' with camera symbol. Under it airy compact horizontal search row 'Consultar preços' arrow, then clean numbered two-step explanatory rows 'Escaneie a nota' and 'Confira e compartilhe'. Bottom native two-tab navigation 'Contribuir' (active) and 'Consultar', safe areas respected. Restrained receipt perforation motif, no fake stats, no product prices, no nested card clutter, no gradients, highly readable type, 44px touch targets. Editorial yet friendly, subtle paper texture, realistic professional app design. Render portrait high resolution.

### Consulta

Premium Brazilian mobile utility app UI concept 'preço coletivo', single portrait phone screen with subtle black iPhone frame and balanced warm paper margins. Match palette #f7f6ef paper, #183f32 forest, #dcebb4 lime; Manrope headings DM Sans body. This is the CONSULT PRICES screen of community receipt app. Small brand top. Bold large 'Antes de comprar, consulte.' subtitle 'Preços de compras reais, compartilhados por todos.' Prominent search input 'Qual produto você procura?' forest search button. Four understated suggestion buttons Leite Arroz Café Feijão. Clean state dropdown 'São Paulo', segmented control 'Mapa' 'Registros'. Beautiful understated pale sage geographic state map of Sao Paulo divided into municipalities, no fake price markers or fake statistics. Below short 'O mapa cresce com a gente.' explanation. Bottom native tab bar 'Contribuir' and active 'Consultar'. Spacious touch-friendly type, realistic accessible interface, subtle matte grain, no nested cards, no purple, no gradients, no fake metrics, no website hero, professional feasible app. Screen text large and legible.

## Auditoria e implementação

A entrada anterior combinava apresentação e escaneamento em uma página longa. A navegação chamava o visitante do site para uma contribuição que depende do app. O redesign separa essas entradas, mantém as fontes locais e a base Nuxt/Capacitor, cria uma navegação inferior no app e preserva busca, filtros estaduais/municipais, mapa, gráficos e revisão de notas. Adiciona link de salto, estados de navegação, safe areas e tratamento de movimento reduzido.

## Validação

- Build de produção do site e geração estática do app passaram.
- 62 testes passaram em 12 suítes sem dependência de banco.
- Três suítes de integração não executaram por falta de `SUPABASE_URL` e `SUPABASE_SERVICE_KEY` no ambiente de testes.
- Chromium: desktop 1440px e mobile 390px; navegação, ausência de rolagem horizontal, separação site/app, busca vazia e erro de consulta verificados.
- Leitura pela câmera e ingestão nativa precisam de validação em aparelho.
