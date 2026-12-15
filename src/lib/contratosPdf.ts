// Leitura de PDF no navegador (pdf.js) + interpretação dos 3 modelos de
// contrato do Ap 307 (locação, administração e intermediação).
//
// Nada sai do aparelho: o PDF é lido no navegador e só os dados que o
// usuário confirmar na revisão vão para o banco. PDF escaneado (foto)
// não tem texto para ler — nesse caso a leitura avisa e nada é preenchido.

export type TipoDocumento = 'locacao' | 'administracao' | 'intermediacao' | 'termo' | 'outro'

export interface CampoExtraido<T> {
  valor: T | null
  fonte: string | null
}

export interface ImovelExtraido {
  titulo: CampoExtraido<string>
  tipo: CampoExtraido<string>
  endereco: CampoExtraido<string>
  bairro: CampoExtraido<string>
  cidade: CampoExtraido<string>
  cep: CampoExtraido<string>
  area_privativa: CampoExtraido<number>
  vagas_garagem: CampoExtraido<number>
  matricula: CampoExtraido<string>
  proprietario_nome: CampoExtraido<string>
  aluguel: CampoExtraido<number>
  condominio: CampoExtraido<number>
  iptu_mensal: CampoExtraido<number>
}

export interface ContratoExtraido {
  inquilino_nome: CampoExtraido<string>
  locador_nome: CampoExtraido<string>
  inicio: CampoExtraido<string> // YYYY-MM-DD
  fim: CampoExtraido<string> // YYYY-MM-DD
  dia_vencimento: CampoExtraido<number>
  aluguel: CampoExtraido<number>
  indice: CampoExtraido<string> // ipca | igpm | inpc
  garantia: CampoExtraido<string> // caucao | fiador | seguro-fianca | titulo-capitalizacao
  caucao_valor: CampoExtraido<number>
  taxa_admin_pct: CampoExtraido<number>
  taxa_a_partir_do_aluguel: CampoExtraido<number>
}

export interface IntermediacaoExtraida {
  comissao_valor: CampoExtraido<number>
  comissao_vencimento: CampoExtraido<string> // YYYY-MM-DD
  corretores: CampoExtraido<string>
  comissao_venda_pct: CampoExtraido<number>
}

export interface LeituraContrato {
  tipo: TipoDocumento
  paginas: number
  semTexto: boolean
  imovel: ImovelExtraido
  contrato: ContratoExtraido
  intermediacao: IntermediacaoExtraida
  semAssinatura: boolean
}

export interface DadosMesclados {
  leituras: LeituraContrato[]
  imovel: ImovelExtraido
  contrato: ContratoExtraido
  intermediacao: IntermediacaoExtraida
  semAssinatura: boolean
  divergencias: string[]
}

export interface Validacao {
  nivel: 'ok' | 'aviso' | 'erro'
  texto: string
}

export interface LinhaRevisao {
  secao: 'Imóvel' | 'Contrato' | 'Intermediação'
  rotulo: string
  valor: string
  fonte: string | null
  faltando: boolean
}

export function rotuloTipoDocumento(t: TipoDocumento): string {
  if (t === 'locacao') return 'Locação'
  if (t === 'administracao') return 'Administração'
  if (t === 'intermediacao') return 'Intermediação'
  if (t === 'termo') return 'Termo'
  return 'Outro (modelo não reconhecido)'
}

// ------------------------------------------------------------------ leitura

/** Extrai o texto de um PDF no navegador. Devolve também o nº de páginas. */
export async function extrairTextoPdf(arquivo: File): Promise<{ texto: string; paginas: number }> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const dados = new Uint8Array(await arquivo.arrayBuffer())
  const doc = await pdfjs.getDocument({ data: dados }).promise
  let texto = ''
  for (let p = 1; p <= doc.numPages; p++) {
    const pagina = await doc.getPage(p)
    const conteudo = await pagina.getTextContent()
    const partes = conteudo.items
      .map((item) => ('str' in item ? String(item.str) : ''))
      .filter((s) => s.trim() !== '')
    texto += partes.join(' ') + '\n'
  }
  return { texto, paginas: doc.numPages }
}

// ------------------------------------------------------------------ utilidades

function normalizar(texto: string): string {
  // O pdf.js junta os itens de texto com espaço, o que deixa "307 ," e
  // "dinheiro ," — colar a pontuação de volta antes de procurar.
  return texto.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
}

/** "1.820,00" -> 1820 | "52,10" -> 52.1 */
function parseMoeda(s: string | undefined | null): number | null {
  if (!s) return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** "12/12/2026" -> "2026-12-12" */
function parseDataBR(s: string | undefined | null): string | null {
  if (!s) return null
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

/** "CLAUDIO CANTONI" -> "Claudio Cantoni" | "LUCAS DE ALMEIDA" -> "Lucas de Almeida" */
function tituloCaso(nome: string): string {
  const minusculas = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
  return nome
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ')
}

function campo<T>(valor: T | null, fonte: string | null): CampoExtraido<T> {
  return { valor, fonte }
}

function nulo<T>(): CampoExtraido<T> {
  return { valor: null, fonte: null }
}

function achar(re: RegExp, texto: string): string | null {
  const m = texto.match(re)
  return m ? m[1] : null
}

function acharData(re: RegExp, texto: string): string | null {
  return parseDataBR(achar(re, texto))
}

function acharMoeda(re: RegExp, texto: string): number | null {
  return parseMoeda(achar(re, texto))
}

// ------------------------------------------------------------------ detecção

function detectarTipo(texto: string): TipoDocumento {
  if (/^termo\b|termo de (complementação|ciência|entrega|compromisso)/i.test(texto.slice(0, 1200))) return 'termo'
  if (/de administração imobiliária/i.test(texto)) return 'administracao'
  if (/de intermediação imobiliária/i.test(texto)) return 'intermediacao'
  if (/contrato de locação residencial/i.test(texto)) return 'locacao'
  return 'outro'
}

// ------------------------------------------------------------------ parser

function vazioImovel(): ImovelExtraido {
  return {
    titulo: nulo(), tipo: nulo(), endereco: nulo(), bairro: nulo(), cidade: nulo(),
    cep: nulo(), area_privativa: nulo(), vagas_garagem: nulo(), matricula: nulo(),
    proprietario_nome: nulo(), aluguel: nulo(), condominio: nulo(), iptu_mensal: nulo(),
  }
}

function vazioContrato(): ContratoExtraido {
  return {
    inquilino_nome: nulo(), locador_nome: nulo(), inicio: nulo(), fim: nulo(),
    dia_vencimento: nulo(), aluguel: nulo(), indice: nulo(), garantia: nulo(),
    caucao_valor: nulo(), taxa_admin_pct: nulo(), taxa_a_partir_do_aluguel: nulo(),
  }
}

function vazioIntermediacao(): IntermediacaoExtraida {
  return {
    comissao_valor: nulo(), comissao_vencimento: nulo(),
    corretores: nulo(), comissao_venda_pct: nulo(),
  }
}

/** Vigência: tenta os padrões de cada modelo; por fim, o maior intervalo de datas do texto. */
function extrairVigencia(texto: string): { inicio: string | null; fim: string | null; fonte: string | null } {
  const padroes: { re: RegExp; fonte: string }[] = [
    { re: /duração de \d+ meses, de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/, fonte: 'Locação · Cláusula 2ª' },
    { re: /locação está prevista de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/, fonte: 'Administração · Cláusula 1ª' },
    { re: /prazo previsto de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/, fonte: 'Intermediação · Cláusula 1ª' },
  ]
  for (const p of padroes) {
    const m = texto.match(p.re)
    if (m) {
      const inicio = parseDataBR(m[1])
      const fim = parseDataBR(m[2])
      if (inicio && fim) return { inicio, fim, fonte: p.fonte }
    }
  }
  // Último recurso: o maior intervalo entre duas datas do texto (a vigência
  // é de meses; o período do primeiro aluguel é de dias).
  const re = /(\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/g
  let melhor: { inicio: string; fim: string; dias: number } | null = null
  for (const m of texto.matchAll(re)) {
    const inicio = parseDataBR(m[1])
    const fim = parseDataBR(m[2])
    if (!inicio || !fim) continue
    const dias = (new Date(fim).getTime() - new Date(inicio).getTime()) / 86400000
    if (dias > 0 && (!melhor || dias > melhor.dias)) melhor = { inicio, fim, dias }
  }
  if (melhor) return { inicio: melhor.inicio, fim: melhor.fim, fonte: 'Texto do contrato' }
  return { inicio: null, fim: null, fonte: null }
}

function extrairEndereco(texto: string): { endereco: string | null; cep: string | null; cidade: string | null; tipo: string | null; titulo: string | null } {
  const endereco = achar(
    /(Apartamento\s+\d+,?\s*bloco \d+,?\s*Condomínio[\s\S]{0,200}?CEP\s*\d{5}-\d{3})/i,
    texto,
  )
  // O CEP é o do endereço do imóvel — não o primeiro CEP do texto
  // (antes vêm os endereços do locador e da locatária).
  const cep = endereco ? (endereco.match(/CEP\s*(\d{5}-\d{3})/)?.[1] ?? null) : null
  const cidade = /Jundiaí\/SP/.test(texto) ? 'Jundiaí' : null
  let tipo: string | null = null
  if (/apartamento/i.test(endereco ?? '')) tipo = 'apartamento'
  else if (/kitnet/i.test(endereco ?? '')) tipo = 'kitnet'
  else if (/galp[ãa]o/i.test(endereco ?? '')) tipo = 'galpao'
  else if (/sobrado/i.test(endereco ?? '')) tipo = 'sobrado'
  else if (/cobertura/i.test(endereco ?? '')) tipo = 'cobertura'
  else if (/casa/i.test(endereco ?? '')) tipo = 'casa'
  let titulo: string | null = null
  const numero = achar(/Apartamento\s+(\d+)/i, endereco ?? '')
  const condominio = achar(/Condomínio\s+([^,]+)/i, endereco ?? '')
  if (numero && condominio) titulo = `Ap. ${numero} — ${tituloCaso(condominio)}`
  return { endereco, cep, cidade, tipo, titulo }
}

/** Interpreta o texto extraído de um PDF e devolve os campos encontrados. */
export function interpretarTexto(textoBruto: string, paginas: number): LeituraContrato {
  const texto = normalizar(textoBruto)
  const tipo = detectarTipo(texto)
  const imovel = vazioImovel()
  const contrato = vazioContrato()
  const intermediacao = vazioIntermediacao()

  // ---- partes
  const locadorLoc = achar(/LOCADOR\s+([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,}?),\s*brasileiro/i, texto)
  const locadorAdm = achar(/CONTRATANTES\s+([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,}?),\s*brasileiro/i, texto)
  const locadorNome = locadorLoc ?? locadorAdm
  if (locadorNome) {
    const nome = tituloCaso(locadorNome)
    contrato.locador_nome = campo(nome, 'Qualificação das partes')
    imovel.proprietario_nome = campo(nome, 'Qualificação das partes')
  }
  const inquilinaLoc = achar(/LOCATÁRIA\s+([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,}?),\s*brasileira/i, texto)
  const inquilinaAdm = achar(/firmado com\s+([A-ZÀ-Ú][A-ZÀ-Ú\s]+?)\./i, texto)
  const inquilinaInt = achar(/celebrado com\s+([A-ZÀ-Ú][A-ZÀ-Ú\s]+?),\s*com prazo/i, texto)
  const inquilinaNome = inquilinaLoc ?? inquilinaAdm ?? inquilinaInt
  if (inquilinaNome) contrato.inquilino_nome = campo(tituloCaso(inquilinaNome), 'Qualificação das partes')

  // ---- imóvel
  const end = extrairEndereco(texto)
  if (end.endereco) imovel.endereco = campo(end.endereco, 'Locação · Cláusula 1ª')
  if (end.cep) imovel.cep = campo(end.cep, 'Locação · Cláusula 1ª')
  if (end.cidade) imovel.cidade = campo(end.cidade, 'Endereço do imóvel')
  if (end.tipo) imovel.tipo = campo(end.tipo, 'Endereço do imóvel')
  if (end.titulo) imovel.titulo = campo(end.titulo, 'Endereço do imóvel')
  const area = acharMoeda(/Área privativa de ([\d,]+)\s*m²/, texto)
  if (area !== null) imovel.area_privativa = campo(area, 'Locação · Cláusula 1ª')
  const vagas = achar(/(\d+)\s+vaga[s]?\s+de garagem/i, texto)
  if (vagas) imovel.vagas_garagem = campo(Number(vagas), 'Locação · Cláusula 1ª')
  const matricula = achar(/matrícula (?:nº|n\.?|no)?\s*([\d.]+)/i, texto)
  if (matricula) imovel.matricula = campo(matricula, 'Administração · Cláusula 1ª')

  // ---- vigência
  const vig = extrairVigencia(texto)
  if (vig.inicio) contrato.inicio = campo(vig.inicio, vig.fonte)
  if (vig.fim) contrato.fim = campo(vig.fim, vig.fonte)

  // ---- aluguel e vencimento
  const aluguel =
    acharMoeda(/aluguel mensal de R\$ ?([\d.]+,\d{2})/, texto) ??
    acharMoeda(/aluguel inicial é de R\$ ?([\d.]+,\d{2})/, texto)
  if (aluguel !== null) {
    contrato.aluguel = campo(aluguel, tipo === 'administracao' ? 'Administração · Cláusula 6ª' : 'Locação · Cláusula 3ª')
    imovel.aluguel = campo(aluguel, 'Locação · Cláusula 3ª')
  }
  const dia =
    achar(/até o dia (\d{1,2}) de cada mês/, texto) ??
    achar(/vencimento mensal no dia (\d{1,2})/, texto)
  if (dia) contrato.dia_vencimento = campo(Number(dia), 'Locação · Cláusula 3ª')

  // ---- condomínio e IPTU
  const condominio =
    acharMoeda(/condomínio ordinário informado é de R\$ ?([\d.]+,\d{2})/, texto) ??
    acharMoeda(/R\$ ?([\d.]+,\d{2}) para o condomínio ordinário/, texto)
  if (condominio !== null) imovel.condominio = campo(condominio, 'Locação · Cláusula 4ª')
  const iptu =
    acharMoeda(/IPTU proporcional à ocupação, estimado em R\$ ?([\d.]+,\d{2})/, texto) ??
    acharMoeda(/R\$ ?([\d.]+,\d{2}) para o IPTU/, texto)
  if (iptu !== null) imovel.iptu_mensal = campo(iptu, 'Locação · Cláusula 4ª')

  // ---- índice e garantia
  if (/IPCA\/IBGE|variação acumulada do IPCA/.test(texto)) contrato.indice = campo('ipca', 'Locação · Cláusula 3ª')
  else if (/IGP-M/.test(texto)) contrato.indice = campo('igpm', 'Texto do contrato')
  else if (/INPC/.test(texto)) contrato.indice = campo('inpc', 'Texto do contrato')
  else if (/\bIPCA\b/.test(texto)) contrato.indice = campo('ipca', 'Texto do contrato')
  const caucao =
    acharMoeda(/caução em dinheiro, no valor de R\$ ?([\d.]+,\d{2})/, texto) ??
    acharMoeda(/caução de R\$ ?([\d.]+,\d{2})/, texto)
  if (caucao !== null) {
    contrato.caucao_valor = campo(caucao, 'Locação · Cláusula 5ª')
    contrato.garantia = campo('caucao', 'Locação · Cláusula 5ª')
  }

  // ---- taxa de administração (só no contrato de administração)
  const taxa = achar(/taxa de (\d+)%/, texto)
  if (taxa) contrato.taxa_admin_pct = campo(Number(taxa), 'Administração · Cláusula 7ª')
  if (/a partir do segundo aluguel/.test(texto)) {
    contrato.taxa_a_partir_do_aluguel = campo(2, 'Administração · Cláusula 7ª')
  }

  // ---- intermediação (só conferência — não há entidade no sistema)
  const comissao = acharMoeda(/remuneração única de R\$ ?([\d.]+,\d{2})/, texto)
  if (comissao !== null) intermediacao.comissao_valor = campo(comissao, 'Intermediação · Cláusula 3ª')
  const comissaoData = acharData(/primeiro aluguel integral, previsto para (\d{2}\/\d{2}\/\d{4})/, texto)
  if (comissaoData) intermediacao.comissao_vencimento = campo(comissaoData, 'Intermediação · Cláusula 3ª')
  const vendaPct = achar(/comissão de (\d+)% sobre o valor da venda/, texto)
  if (vendaPct) intermediacao.comissao_venda_pct = campo(Number(vendaPct), 'Intermediação · Cláusula 6ª')
  const corretores: string[] = []
  const c1 = texto.match(/LUCAS DE ALMEIDA, corretor de imóveis, CRECI-SP nº ([\d.]+-F)/)
  const c2 = texto.match(/SÉRGIO CARLOS DE REZENDE, corretor de imóveis, CRECI-SP nº ([\d.]+-F)/)
  if (c1) corretores.push(`Lucas de Almeida (CRECI-SP ${c1[1]})`)
  if (c2) corretores.push(`Sérgio Carlos de Rezende (CRECI-SP ${c2[1]})`)
  if (corretores.length) intermediacao.corretores = campo(corretores.join(' e '), 'Intermediação · Contratados')

  const semAssinatura = /Jundiaí,\s*_{2,}\s*de/.test(texto)
  const semTexto = texto.length < 50

  return { tipo, paginas, semTexto, imovel, contrato, intermediacao, semAssinatura }
}

// ------------------------------------------------------------------ mesclagem

function escolher(
  rotulo: string,
  opcoes: CampoExtraido<unknown>[],
  divergencias: string[],
): CampoExtraido<unknown> {
  const presentes = opcoes.filter((o) => o.valor !== null && o.valor !== undefined && o.valor !== '')
  if (presentes.length === 0) return { valor: null, fonte: null }
  const primeiro = presentes[0]
  const equivalente = (a: unknown, b: unknown): boolean => {
    const limpar = (v: unknown) => String(v)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ').trim()
    const x = limpar(a); const y = limpar(b)
    return x === y || x.includes(y) || y.includes(x)
  }
  for (const outro of presentes.slice(1)) {
    if (!equivalente(outro.valor, primeiro.valor)) {
      const texto = `${rotulo}: ${primeiro.fonte ?? 'um documento'} diz ${String(primeiro.valor)}, e ${outro.fonte ?? 'outro documento'} diz ${String(outro.valor)} — usei o primeiro. Confira.`
      if (!divergencias.includes(texto)) divergencias.push(texto)
    }
  }
  return primeiro
}

/** Junta as leituras de vários PDFs: locação tem prioridade no imóvel e no
 *  contrato; administração, na taxa; intermediação, na comissão. */
export function mesclarLeituras(leituras: LeituraContrato[]): DadosMesclados {
  const ordem = (t: TipoDocumento): number =>
    t === 'locacao' ? 0 : t === 'administracao' ? 1 : t === 'intermediacao' ? 2 : 3
  const docs = [...leituras].sort((a, b) => ordem(a.tipo) - ordem(b.tipo))
  const divergencias: string[] = []

  const pegarImovel = <K extends keyof ImovelExtraido>(chave: K): ImovelExtraido[K] =>
    escolher(`Imóvel · ${String(chave)}`, docs.map((d) => d.imovel[chave]), divergencias) as ImovelExtraido[K]
  const pegarContrato = <K extends keyof ContratoExtraido>(chave: K): ContratoExtraido[K] =>
    escolher(`Contrato · ${String(chave)}`, docs.map((d) => d.contrato[chave]), divergencias) as ContratoExtraido[K]
  const pegarInterm = <K extends keyof IntermediacaoExtraida>(chave: K): IntermediacaoExtraida[K] =>
    escolher(`Intermediação · ${String(chave)}`, docs.map((d) => d.intermediacao[chave]), divergencias) as IntermediacaoExtraida[K]

  const imovel: ImovelExtraido = {
    titulo: pegarImovel('titulo'), tipo: pegarImovel('tipo'), endereco: pegarImovel('endereco'),
    bairro: pegarImovel('bairro'), cidade: pegarImovel('cidade'), cep: pegarImovel('cep'),
    area_privativa: pegarImovel('area_privativa'), vagas_garagem: pegarImovel('vagas_garagem'),
    matricula: pegarImovel('matricula'), proprietario_nome: pegarImovel('proprietario_nome'),
    aluguel: pegarImovel('aluguel'), condominio: pegarImovel('condominio'), iptu_mensal: pegarImovel('iptu_mensal'),
  }
  const contrato: ContratoExtraido = {
    inquilino_nome: pegarContrato('inquilino_nome'), locador_nome: pegarContrato('locador_nome'),
    inicio: pegarContrato('inicio'), fim: pegarContrato('fim'),
    dia_vencimento: pegarContrato('dia_vencimento'), aluguel: pegarContrato('aluguel'),
    indice: pegarContrato('indice'), garantia: pegarContrato('garantia'),
    caucao_valor: pegarContrato('caucao_valor'), taxa_admin_pct: pegarContrato('taxa_admin_pct'),
    taxa_a_partir_do_aluguel: pegarContrato('taxa_a_partir_do_aluguel'),
  }
  const intermediacao: IntermediacaoExtraida = {
    comissao_valor: pegarInterm('comissao_valor'), comissao_vencimento: pegarInterm('comissao_vencimento'),
    corretores: pegarInterm('corretores'), comissao_venda_pct: pegarInterm('comissao_venda_pct'),
  }

  return {
    leituras, imovel, contrato, intermediacao,
    semAssinatura: leituras.some((l) => l.semAssinatura),
    divergencias,
  }
}

// ------------------------------------------------------------------ validação

function formatarDataBR(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function formatarReaisSimples(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function mesesEntre(inicio: string, fim: string): number {
  const a = new Date(inicio + 'T00:00:00')
  const b = new Date(fim + 'T00:00:00')
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
}

export function validarDados(d: DadosMesclados): Validacao[] {
  const out: Validacao[] = []
  const c = d.contrato
  const im = d.imovel

  if (c.caucao_valor.valor !== null && c.aluguel.valor !== null) {
    const esperado = Number((c.aluguel.valor * 3).toFixed(2))
    if (Math.abs(c.caucao_valor.valor - esperado) < 0.01) {
      out.push({ nivel: 'ok', texto: `Caução de ${formatarReaisSimples(c.caucao_valor.valor)} = 3 aluguéis de ${formatarReaisSimples(c.aluguel.valor)}.` })
    } else {
      out.push({ nivel: 'erro', texto: `Caução de ${formatarReaisSimples(c.caucao_valor.valor)} não é 3× o aluguel de ${formatarReaisSimples(c.aluguel.valor)} (esperado ${formatarReaisSimples(esperado)}). Confira.` })
    }
  } else {
    out.push({ nivel: 'aviso', texto: 'Não consegui conferir a caução (falta o aluguel ou o valor da caução).' })
  }

  if (c.taxa_admin_pct.valor !== null && c.taxa_a_partir_do_aluguel.valor !== null) {
    if (c.taxa_admin_pct.valor === 10 && c.taxa_a_partir_do_aluguel.valor === 2) {
      out.push({ nivel: 'ok', texto: 'Taxa de administração de 10% a partir do 2º aluguel recebido, como no contrato.' })
    } else {
      out.push({ nivel: 'aviso', texto: `Taxa lida: ${c.taxa_admin_pct.valor}% a partir do ${c.taxa_a_partir_do_aluguel.valor}º aluguel — confira se é isso mesmo.` })
    }
  } else {
    out.push({ nivel: 'aviso', texto: 'Taxa de administração não encontrada no texto — confira no contrato de administração e digite no formulário.' })
  }

  if (c.inicio.valor && c.fim.valor) {
    if (c.fim.valor > c.inicio.valor) {
      out.push({ nivel: 'ok', texto: `Vigência de ${formatarDataBR(c.inicio.valor)} a ${formatarDataBR(c.fim.valor)} (${mesesEntre(c.inicio.valor, c.fim.valor)} meses).` })
    } else {
      out.push({ nivel: 'erro', texto: 'O fim do contrato está antes do início. Confira as datas.' })
    }
  } else {
    out.push({ nivel: 'erro', texto: 'Falta a vigência (início ou fim do contrato).' })
  }

  if (c.dia_vencimento.valor !== null) {
    if (c.dia_vencimento.valor >= 1 && c.dia_vencimento.valor <= 28) {
      out.push({ nivel: 'ok', texto: `Vencimento no dia ${c.dia_vencimento.valor}.` })
    } else {
      out.push({ nivel: 'erro', texto: `Dia de vencimento inválido: ${c.dia_vencimento.valor}. Precisa ser de 1 a 28.` })
    }
  }

  if (!c.locador_nome.valor || !c.inquilino_nome.valor) {
    out.push({ nivel: 'erro', texto: `Falta uma das partes: ${!c.locador_nome.valor ? 'proprietário' : ''}${!c.locador_nome.valor && !c.inquilino_nome.valor ? ' e ' : ''}${!c.inquilino_nome.valor ? 'inquilina' : ''}.` })
  } else {
    out.push({ nivel: 'ok', texto: `Partes: ${c.locador_nome.valor} (proprietário) e ${c.inquilino_nome.valor} (inquilina).` })
  }

  if (d.semAssinatura) {
    out.push({ nivel: 'aviso', texto: 'Os contratos estão com data e assinaturas em branco — ainda não assinados. A leitura vale para o cadastro; as assinaturas precisam ser coletadas antes das chaves.' })
  }

  if (im.iptu_mensal.valor !== null) {
    out.push({ nivel: 'aviso', texto: `IPTU de ${formatarReaisSimples(im.iptu_mensal.valor)} é o valor mensal estimado no contrato. O parcelamento em 10x de fev a nov não está escrito no contrato — confirme antes de gerar as cobranças.` })
  }

  for (const div of d.divergencias) out.push({ nivel: 'erro', texto: div })

  if (d.intermediacao.comissao_valor.valor !== null) {
    out.push({ nivel: 'ok', texto: `Intermediação detectada: comissão única de ${formatarReaisSimples(d.intermediacao.comissao_valor.valor)}. O contrato documental será criado; divisão/comissão detalhada deve ficar na observação do lote.` })
  }

  return out
}

// ------------------------------------------------------------------ revisão

function valorParaTexto(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (typeof valor === 'number') return Number.isInteger(valor) ? String(valor) : valor.toLocaleString('pt-BR')
  return String(valor)
}

function valorReais(valor: number | null): string {
  return valor === null ? '—' : formatarReaisSimples(valor)
}

export function linhasRevisao(d: DadosMesclados): LinhaRevisao[] {
  const im = d.imovel
  const c = d.contrato
  const it = d.intermediacao
  const linha = (
    secao: LinhaRevisao['secao'],
    rotulo: string,
    valor: string,
    fonte: string | null,
  ): LinhaRevisao => ({ secao, rotulo, valor, fonte, faltando: valor === '—' })

  return [
    linha('Imóvel', 'Título', valorParaTexto(im.titulo.valor), im.titulo.fonte),
    linha('Imóvel', 'Tipo', im.tipo.valor === 'apartamento' ? 'Apartamento' : valorParaTexto(im.tipo.valor), im.tipo.fonte),
    linha('Imóvel', 'Endereço', valorParaTexto(im.endereco.valor), im.endereco.fonte),
    linha('Imóvel', 'Cidade', valorParaTexto(im.cidade.valor), im.cidade.fonte),
    linha('Imóvel', 'CEP', valorParaTexto(im.cep.valor), im.cep.fonte),
    linha('Imóvel', 'Área privativa (m²)', im.area_privativa.valor === null ? '—' : `${im.area_privativa.valor.toLocaleString('pt-BR')} m²`, im.area_privativa.fonte),
    linha('Imóvel', 'Vagas de garagem', valorParaTexto(im.vagas_garagem.valor), im.vagas_garagem.fonte),
    linha('Imóvel', 'Matrícula', valorParaTexto(im.matricula.valor), im.matricula.fonte),
    linha('Imóvel', 'Proprietário', valorParaTexto(im.proprietario_nome.valor), im.proprietario_nome.fonte),
    linha('Imóvel', 'Aluguel mensal', valorReais(im.aluguel.valor), im.aluguel.fonte),
    linha('Imóvel', 'Condomínio mensal', valorReais(im.condominio.valor), im.condominio.fonte),
    linha('Imóvel', 'IPTU mensal', valorReais(im.iptu_mensal.valor), im.iptu_mensal.fonte),
    linha('Contrato', 'Inquilina', valorParaTexto(c.inquilino_nome.valor), c.inquilino_nome.fonte),
    linha('Contrato', 'Proprietário', valorParaTexto(c.locador_nome.valor), c.locador_nome.fonte),
    linha('Contrato', 'Início', c.inicio.valor ? formatarDataBR(c.inicio.valor) : '—', c.inicio.fonte),
    linha('Contrato', 'Fim', c.fim.valor ? formatarDataBR(c.fim.valor) : '—', c.fim.fonte),
    linha('Contrato', 'Dia do vencimento', valorParaTexto(c.dia_vencimento.valor), c.dia_vencimento.fonte),
    linha('Contrato', 'Aluguel mensal', valorReais(c.aluguel.valor), c.aluguel.fonte),
    linha('Contrato', 'Índice de reajuste', c.indice.valor === 'ipca' ? 'IPCA' : valorParaTexto(c.indice.valor), c.indice.fonte),
    linha('Contrato', 'Garantia', c.garantia.valor === 'caucao' ? 'Caução' : valorParaTexto(c.garantia.valor), c.garantia.fonte),
    linha('Contrato', 'Valor da caução', valorReais(c.caucao_valor.valor), c.caucao_valor.fonte),
    linha('Contrato', 'Taxa de administração', c.taxa_admin_pct.valor === null ? '—' : `${c.taxa_admin_pct.valor}%`, c.taxa_admin_pct.fonte),
    linha('Contrato', 'Taxa a partir do aluguel nº', valorParaTexto(c.taxa_a_partir_do_aluguel.valor), c.taxa_a_partir_do_aluguel.fonte),
    linha('Intermediação', 'Comissão única', valorReais(it.comissao_valor.valor), it.comissao_valor.fonte),
    linha('Intermediação', 'Comissão vence em', it.comissao_vencimento.valor ? formatarDataBR(it.comissao_vencimento.valor) : '—', it.comissao_vencimento.fonte),
    linha('Intermediação', 'Corretores', valorParaTexto(it.corretores.valor), it.corretores.fonte),
    linha('Intermediação', 'Comissão de venda', it.comissao_venda_pct.valor === null ? '—' : `${it.comissao_venda_pct.valor}%`, it.comissao_venda_pct.fonte),
  ]
}
