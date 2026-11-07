import { parse as parseHtml } from 'node-html-parser'

export interface NfceEstabelecimento {
  cnpj: string
  razaoSocial: string
  endereco: string
  municipio: string
  uf: string
}

export interface NfceItem {
  descricao: string
  codigoInterno: string
  quantidade: number
  unidade: string
  valorUnitario: number
  valorTotal: number
}

export interface NfceData {
  chaveAcesso: string
  estabelecimento: NfceEstabelecimento
  itens: NfceItem[]
  valorTotal: number
  dataEmissao: string // ISO 8601
}

/** Normalize a Brazilian decimal string like "5,55" to a JS number 5.55. */
function parseBrNumber(value: string): number {
  return parseFloat(value.replace(/\./g, '').replace(',', '.'))
}

/**
 * Normalize a Brazilian date string "dd/mm/yyyy hh:mm:ss" to ISO "yyyy-mm-ddThh:mm:ss".
 * Only the date+time portion is preserved; no timezone offset is added.
 */
function parseBrDate(value: string): string {
  // Expected format: "26/10/2026 11:39:25"
  const match = value.match(
    /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}:\d{2}:\d{2})$/,
  )
  if (!match) {
    throw new Error(`Formato de data inválido: "${value}"`)
  }
  const [, dd, mm, yyyy, time] = match
  return `${yyyy}-${mm}-${dd}T${time}`
}

/**
 * Parses a Sefaz NFC-e consult response into a structured NfceData object.
 * Throws Error if required fields cannot be found.
 *
 * Aceita as duas famílias de portal: a **página HTML** (SP, RJ) e o **XML
 * canônico da NF-e** (PE e demais estados no SVRS, que servem o XML com uma
 * folha XSL). Despacha pelo formato detectado.
 *
 * Pure function: no network, no fs — the caller must provide the content string.
 */
export function parseNfcePage(html: string): NfceData {
  if (!html || html.trim().length === 0) {
    throw new Error('HTML vazio ou inválido')
  }

  // Família XML: documento da NF-e (começa com <?xml ou traz <nfeProc>/<infNFe>).
  if (/^\s*<\?xml/i.test(html) || /<nfeProc[\s>]/i.test(html) || /<infNFe[\s>]/i.test(html)) {
    return parseNfceXml(html)
  }

  const root = parseHtml(html)

  // ── Estabelecimento ────────────────────────────────────────────────────────

  // Razão social is in <div id="u20" class="txtTopo">
  const razaoSocialEl = root.querySelector('#u20')
  if (!razaoSocialEl) {
    throw new Error('Razão social não encontrada (#u20)')
  }
  const razaoSocial = razaoSocialEl.text.trim()

  // CNPJ is in a .text div that contains "CNPJ:"
  const textDivs = root.querySelectorAll('.text')
  let cnpjRaw: string | null = null
  let cnpjEl: (typeof textDivs)[0] | null = null

  for (const div of textDivs) {
    if (div.text.includes('CNPJ:')) {
      cnpjRaw = div.text
      cnpjEl = div
      break
    }
  }

  // Locate the address structurally: it must be the next element sibling of the
  // CNPJ div within the same parent container.  This avoids silently misreading
  // if another .text node is ever inserted elsewhere on the page.
  let enderecoRaw: string | null = null
  if (cnpjEl) {
    const siblings = cnpjEl.parentNode?.childNodes ?? []
    let found = false
    for (const node of siblings) {
      if (found && node.nodeType === 1 /* ELEMENT_NODE */) {
        enderecoRaw = (node as typeof cnpjEl).text
        break
      }
      if (node === cnpjEl) found = true
    }
  }

  if (!cnpjRaw) {
    throw new Error('CNPJ não encontrado')
  }

  // Extract 14 consecutive digits from "03.843.785/0002-33"
  const cnpjMatch = cnpjRaw.match(/(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})-(\d{2})/)
  if (!cnpjMatch) {
    throw new Error(`CNPJ em formato inesperado: "${cnpjRaw}"`)
  }
  const cnpj = cnpjMatch.slice(1).join('')

  if (!enderecoRaw) {
    throw new Error('Endereço não encontrado')
  }

  // Address format: "RUA XAVANTES , 411 , , PEDREGULHO , GUARATINGUETA , SP"
  // Split on commas, trim each part
  const addrParts = enderecoRaw
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0)

  if (addrParts.length < 2) {
    throw new Error(`Endereço em formato inesperado: "${enderecoRaw}"`)
  }

  // Last part is UF, second-to-last is municipio
  const uf = addrParts[addrParts.length - 1]
  const municipio = addrParts[addrParts.length - 2]
  // Everything before municipio is the street address
  const endereco = addrParts.slice(0, addrParts.length - 2).join(', ')

  if (!uf || !municipio || !endereco) {
    throw new Error('Endereço incompleto no HTML')
  }

  // ── Items ──────────────────────────────────────────────────────────────────

  // Items are <tr id="Item + N"> rows inside #tabResult
  const itemRows = root.querySelectorAll('#tabResult tr[id^="Item"]')

  if (itemRows.length === 0) {
    throw new Error('Nenhum item encontrado na nota')
  }

  const itens: NfceItem[] = itemRows.map((row, i) => {
    // SP/RJ usam `.txtTit`; PR usa `.txtTit2` para a descrição do item.
    const descricaoEl = row.querySelector('.txtTit, .txtTit2')
    if (!descricaoEl) throw new Error(`Item ${i + 1}: .txtTit/.txtTit2 não encontrado`)
    const descricao = descricaoEl.text.trim()

    const codigoEl = row.querySelector('.RCod')
    if (!codigoEl) throw new Error(`Item ${i + 1}: .RCod não encontrado`)
    // "(Código: 3999 )" no SP/RJ, "(Código: 7896262500043)" no PR (sem espaço
    // antes do `)`) — pega tudo que não for espaço nem o parêntese de fecho.
    const codigoMatch = codigoEl.text.match(/Código:\s*([^\s)]+)/)
    if (!codigoMatch) throw new Error(`Item ${i + 1}: código não extraível`)
    const codigoInterno = codigoMatch[1]

    const qtdEl = row.querySelector('.Rqtd')
    if (!qtdEl) throw new Error(`Item ${i + 1}: .Rqtd não encontrado`)
    const qtdMatch = qtdEl.text.match(/Qtde\.:\s*([\d,]+)/)
    if (!qtdMatch) throw new Error(`Item ${i + 1}: quantidade não extraível`)
    const quantidade = parseBrNumber(qtdMatch[1])

    const unEl = row.querySelector('.RUN')
    if (!unEl) throw new Error(`Item ${i + 1}: .RUN não encontrado`)
    const unMatch = unEl.text.match(/UN:\s*(\S+)/)
    if (!unMatch) throw new Error(`Item ${i + 1}: unidade não extraível`)
    const unidade = unMatch[1]

    const unitEl = row.querySelector('.RvlUnit')
    if (!unitEl) throw new Error(`Item ${i + 1}: .RvlUnit não encontrado`)
    const unitMatch = unitEl.text.match(/Vl\.\s*Unit\.:\s*([\d,.]+)/)
    if (!unitMatch) throw new Error(`Item ${i + 1}: valorUnitario não extraível`)
    const valorUnitario = parseBrNumber(unitMatch[1])

    // Item total value is in the second <td> of the row, inside <span class="valor">
    const valorEl = row.querySelector('.valor')
    if (!valorEl) throw new Error(`Item ${i + 1}: .valor não encontrado`)
    const valorTotal = parseBrNumber(valorEl.text.trim())

    return { descricao, codigoInterno, quantidade, unidade, valorUnitario, valorTotal }
  })

  // ── Valor Total (valor a pagar) ────────────────────────────────────────────

  // The "Valor a pagar R$:" row has class "linhaShade" and a <label> containing
  // "pagar".  We explicitly match on that label so a future "descontos" or other
  // shaded row cannot be accidentally selected.
  const linhaShadeRows = root.querySelectorAll('.linhaShade')
  const linhaShade = linhaShadeRows.find((el) =>
    el.querySelector('label')?.text.toLowerCase().includes('pagar'),
  ) ?? null
  if (!linhaShade) {
    throw new Error('Valor a pagar não encontrado (.linhaShade com label "pagar")')
  }
  const valorTotalEl = linhaShade.querySelector('.txtMax')
  if (!valorTotalEl) {
    throw new Error('Valor a pagar não encontrado (.txtMax dentro de .linhaShade)')
  }
  const valorTotal = parseBrNumber(valorTotalEl.text.trim())

  // ── Data de Emissão ────────────────────────────────────────────────────────

  // "Emissão: 26/10/2026 11:39:25" is inside an <li> in .jqm-collapsible
  // Find the <li> that contains the word "Emissão:"
  let dataEmissao: string | null = null
  const listItems = root.querySelectorAll('ul.jqm-listview li, ul[data-role="listview"] li')
  for (const li of listItems) {
    const text = li.text
    const emissaoMatch = text.match(
      /Emiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2})/,
    )
    if (emissaoMatch) {
      dataEmissao = parseBrDate(emissaoMatch[1])
      break
    }
  }

  if (!dataEmissao) {
    throw new Error('Data de emissão não encontrada')
  }

  // ── Chave de Acesso ────────────────────────────────────────────────────────

  // Displayed as "3526 1003 8437 8500 0233 ..." in <span class="chave">
  const chaveEl = root.querySelector('.chave')
  if (!chaveEl) {
    throw new Error('Chave de acesso não encontrada (.chave)')
  }
  const chaveAcesso = chaveEl.text.replace(/\s/g, '')
  if (!/^\d{44}$/.test(chaveAcesso)) {
    throw new Error(`Chave de acesso inválida: "${chaveAcesso}"`)
  }

  // ── Assemble ───────────────────────────────────────────────────────────────

  return {
    chaveAcesso,
    estabelecimento: { cnpj, razaoSocial, endereco, municipio, uf },
    itens,
    valorTotal,
    dataEmissao,
  }
}

/**
 * Parses the canonical NF-e XML (schema `portalfiscal.inf.br/nfe`) into the same
 * NfceData shape. Usado por estados que devolvem o XML na consulta (ex.: PE).
 *
 * Nota: o XML usa ponto como separador decimal ("0.455", "2.98") — diferente da
 * página HTML (vírgula BR) —, então aqui usamos `Number()` direto.
 *
 * node-html-parser rebaixa os nomes das tags para minúsculo; por isso todas as
 * consultas abaixo são em minúsculo (`infnfe`, `xprod`, `vuncom`, ...).
 */
function parseNfceXml(xml: string): NfceData {
  const root = parseHtml(xml)

  const inf = root.querySelector('infnfe')
  if (!inf) {
    throw new Error('XML da NF-e inválido: <infNFe> não encontrado')
  }

  // ── Chave de acesso: atributo Id = "NFe" + 44 dígitos ──────────────────────
  const chaveAcesso = (inf.getAttribute('id') ?? '').replace(/^NFe/i, '')
  if (!/^\d{44}$/.test(chaveAcesso)) {
    throw new Error(`Chave de acesso inválida no XML: "${chaveAcesso}"`)
  }

  // ── Estabelecimento (emit) ──────────────────────────────────────────────────
  const emit = inf.querySelector('emit')
  if (!emit) {
    throw new Error('XML da NF-e inválido: <emit> não encontrado')
  }
  const cnpj = emit.querySelector('cnpj')?.text.trim() ?? ''
  if (!/^\d{14}$/.test(cnpj)) {
    throw new Error(`CNPJ inválido no XML: "${cnpj}"`)
  }
  const razaoSocial = emit.querySelector('xnome')?.text.trim() ?? ''

  const ender = emit.querySelector('enderemit')
  const uf = ender?.querySelector('uf')?.text.trim() ?? ''
  const municipio = ender?.querySelector('xmun')?.text.trim() ?? ''
  const endereco = [
    ender?.querySelector('xlgr')?.text.trim() ?? '',
    ender?.querySelector('nro')?.text.trim() ?? '',
    ender?.querySelector('xbairro')?.text.trim() ?? '',
  ]
    .filter((p) => p.length > 0)
    .join(', ')
  if (!uf || !municipio || !endereco) {
    throw new Error('Endereço incompleto no XML')
  }

  // ── Itens (det > prod) ──────────────────────────────────────────────────────
  const dets = inf.querySelectorAll('det')
  if (dets.length === 0) {
    throw new Error('Nenhum item encontrado no XML')
  }
  const itens: NfceItem[] = dets.map((det, i) => {
    const prod = det.querySelector('prod')
    if (!prod) {
      throw new Error(`Item ${i + 1}: <prod> não encontrado no XML`)
    }
    const numProd = (sel: string) => Number(prod.querySelector(sel)?.text.trim())
    return {
      descricao: prod.querySelector('xprod')?.text.trim() ?? '',
      codigoInterno: prod.querySelector('cprod')?.text.trim() ?? '',
      quantidade: numProd('qcom'),
      unidade: prod.querySelector('ucom')?.text.trim() ?? '',
      valorUnitario: numProd('vuncom'),
      valorTotal: numProd('vprod'),
    }
  })

  // ── Valor total: ICMSTot/vNF (valor da nota, decimal com ponto) ─────────────
  const valorTotal = Number(inf.querySelector('icmstot vnf')?.text.trim())
  if (!Number.isFinite(valorTotal)) {
    throw new Error('Valor total (vNF) não encontrado no XML')
  }

  // ── Data de emissão: ide/dhEmi já é ISO 8601 ("...T12:45:11-03:00"). ─────────
  // Preservamos data+hora sem offset, igual ao caminho HTML.
  const dhEmi = inf.querySelector('ide dhemi')?.text.trim() ?? ''
  const dataEmissao = dhEmi.slice(0, 19)
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(dataEmissao)) {
    throw new Error(`Data de emissão inválida no XML: "${dhEmi}"`)
  }

  return {
    chaveAcesso,
    estabelecimento: { cnpj, razaoSocial, endereco, municipio, uf },
    itens,
    valorTotal,
    dataEmissao,
  }
}
