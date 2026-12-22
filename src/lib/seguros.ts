// Seguros (apólices): a apólice de seguro de cada imóvel/contrato —
// a do Ap 307 é o seguro incêndio, exigido pelo contrato de locação.
// Guarda seguradora, número da apólice, vigência e data de renovação,
// com ou sem o PDF anexo. Só a administração vê: o bucket e a tabela
// têm RLS restrito a admins (migration 0012). A área do locador, a
// área do inquilino e o Portal anônimo nunca tocam aqui.
// A leitura do PDF usa o mesmo pdf.js do leitor de contratos
// (contratosPdf.ts): o PDF é lido no navegador e só os dados que o
// usuário confirmar na revisão vão para o formulário — nada é
// inventado. PDF escaneado (foto) não tem texto para ler.
import { supabase } from './supabase'
import { extrairTextoPdf } from './contratosPdf'
import { hojeISO } from './formatar'

export const BUCKET_APOLICES = 'apolices'

export type TipoSeguro = 'incendio' | 'residencial' | 'outro'
export type StatusPagamentoSeguro = 'nao_pago' | 'pago' | 'a_confirmar'

export const ROTULO_STATUS_PAGAMENTO_SEGURO: Record<StatusPagamentoSeguro, string> = {
  nao_pago: 'Boleto não pago',
  pago: 'Boleto pago',
  a_confirmar: 'Pagamento a confirmar',
}

export const ROTULO_TIPO_SEGURO: Record<TipoSeguro, string> = {
  incendio: 'Incêndio',
  residencial: 'Residencial',
  outro: 'Outro',
}

export interface Seguro {
  id: number
  contrato_id: number | null
  imovel_id: number | null
  seguradora: string
  numero_apolice: string
  tipo: TipoSeguro
  cobertura: string | null
  premio: number | null
  inicio_vigencia: string | null
  fim_vigencia: string | null
  data_renovacao: string | null
  arquivo: string | null
  nome_arquivo: string | null
  tamanho_bytes: number | null
  observacao: string | null
  segurada_nome?: string | null
  status_pagamento?: StatusPagamentoSeguro | string | null
  vencimento_premio?: string | null
  assistencia_saldo?: number | null
  assistencia_validade?: string | null
  assistencia_observacao?: string | null
  created_at: string
}

export interface SeguroInput {
  contrato_id: number | null
  imovel_id: number | null
  seguradora: string
  numero_apolice: string
  tipo: TipoSeguro
  cobertura: string
  premio: number | null
  inicio_vigencia: string
  fim_vigencia: string
  data_renovacao: string
  observacao: string
  segurada_nome?: string
  status_pagamento?: StatusPagamentoSeguro
  vencimento_premio?: string
  assistencia_saldo?: number | null
  assistencia_validade?: string
  assistencia_observacao?: string
}

export interface EstadoPagamentoSeguro {
  status: StatusPagamentoSeguro
  rotulo: string
  vencimento: string | null
  segurada: string | null
}

/**
 * Fonte única do estado do boleto. Prefere as colunas estruturadas da
 * migration 0021; enquanto ela não existe, lê somente afirmações
 * explícitas da observação. Sem prova, nunca chama de pago.
 */
export function estadoPagamentoSeguro(seguro: Partial<Seguro>): EstadoPagamentoSeguro {
  const observacao = String(seguro.observacao ?? '')
  const statusBruto = String(seguro.status_pagamento ?? '').trim()
  let status: StatusPagamentoSeguro
  if (statusBruto === 'nao_pago' || statusBruto === 'pago' || statusBruto === 'a_confirmar') status = statusBruto
  else if (/não pago|nao pago|boleto[^.]*pendente/i.test(observacao)) status = 'nao_pago'
  else if (/(?:boleto|prêmio|premio)[^.]*\bpago\b|pagamento confirmado/i.test(observacao)) status = 'pago'
  else status = 'a_confirmar'

  let vencimento = String(seguro.vencimento_premio ?? '').slice(0, 10) || null
  if (!vencimento) {
    const m = observacao.match(/venc(?:imento)?\.?\s*(?:em\s*)?(\d{2})\/(\d{2})\/(\d{4})/i)
    if (m) vencimento = `${m[3]}-${m[2]}-${m[1]}`
  }
  let segurada = String(seguro.segurada_nome ?? '').trim() || null
  if (!segurada) {
    const m = observacao.match(/segurad[ao]\s*:\s*([^.;]+)/i)
    if (m) segurada = m[1].trim()
  }
  return { status, rotulo: ROTULO_STATUS_PAGAMENTO_SEGURO[status], vencimento, segurada }
}

function textoErro(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message)
  return ''
}

/** Erro em português simples; avisa quando a migration 0012 ainda não foi rodada. */
export function erroSeguroAmigavel(err: unknown): string {
  const m = textoErro(err)
  if (/Bucket not found/i.test(m)) {
    return 'O armazenamento das apólices ainda não foi criado — rode a migration 0012 no Supabase (SQL Editor).'
  }
  if (/seguros/i.test(m) && (/does not exist|Could not find the table/i.test(m))) {
    return 'A tabela de seguros ainda não existe — rode a migration 0012 no Supabase (SQL Editor).'
  }
  if (/row-level security/i.test(m)) return 'Sem permissão para mexer nos seguros. Fale com o responsável.'
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Verifique a internet e tente de novo.'
  return m || 'Não consegui completar essa ação com os seguros.'
}

function sanitizarParte(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'apolice'
}

/** Lista as apólices (ou só as de um contrato/imóvel, com filtro). */
export async function listarSeguros(): Promise<Seguro[]> {
  const { data, error } = await supabase.from('seguros').select('*').order('data_renovacao', { ascending: true, nullsFirst: false }).order('id', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as Seguro[]
}

async function enviarArquivoApolice(arquivo: File, prefixo: string): Promise<{ caminho: string; nome: string; tamanho: number }> {
  const nome = sanitizarParte(arquivo.name.replace(/\.[^.]+$/, '')) || 'apolice'
  const ext = (arquivo.name.match(/\.([^.]+)$/)?.[1] ?? 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf'
  const caminho = `${prefixo}/${Date.now()}-${nome}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET_APOLICES)
    .upload(caminho, arquivo, { contentType: arquivo.type || undefined, upsert: false })
  if (error) throw new Error(error.message)
  return { caminho, nome: arquivo.name, tamanho: arquivo.size }
}

function prefixoArquivo(input: SeguroInput): string {
  if (input.contrato_id) return `contrato-${input.contrato_id}`
  if (input.imovel_id) return `imovel-${input.imovel_id}`
  return 'avulso'
}

function payload(input: SeguroInput): Record<string, unknown> {
  return {
    contrato_id: input.contrato_id,
    imovel_id: input.imovel_id,
    seguradora: input.seguradora.trim(),
    numero_apolice: input.numero_apolice.trim(),
    tipo: input.tipo,
    cobertura: input.cobertura.trim() || null,
    premio: input.premio,
    inicio_vigencia: input.inicio_vigencia || null,
    fim_vigencia: input.fim_vigencia || null,
    // Renovação em branco usa o fim da vigência (é a regra mais comum).
    data_renovacao: input.data_renovacao || input.fim_vigencia || null,
    observacao: input.observacao.trim() || null,
    segurada_nome: input.segurada_nome?.trim() || null,
    status_pagamento: input.status_pagamento ?? 'a_confirmar',
    vencimento_premio: input.vencimento_premio || null,
    assistencia_saldo: input.assistencia_saldo ?? null,
    assistencia_validade: input.assistencia_validade || null,
    assistencia_observacao: input.assistencia_observacao?.trim() || null,
  }
}

const CAMPOS_PAGAMENTO_SEGURO = ['segurada_nome', 'status_pagamento', 'vencimento_premio', 'assistencia_saldo', 'assistencia_validade', 'assistencia_observacao']
function semCamposPagamento(dados: Record<string, unknown>): Record<string, unknown> {
  const copia = { ...dados }
  for (const campo of CAMPOS_PAGAMENTO_SEGURO) delete copia[campo]
  return copia
}
function erroColunaPagamento(mensagem: string): boolean {
  return /segurada_nome|status_pagamento|vencimento_premio|assistencia_|schema cache|column/i.test(mensagem)
}

/**
 * Salva uma apólice. O arquivo é OPCIONAL: dá para preencher só os
 * dados (seguradora, número, vigência) sem anexar nada, e dá para
 * anexar o PDF junto com os dados. Devolve a apólice criada.
 */
export async function criarSeguro(input: SeguroInput, arquivo: File | null): Promise<Seguro> {
  let anexo: { caminho: string; nome: string; tamanho: number } | null = null
  if (arquivo) anexo = await enviarArquivoApolice(arquivo, prefixoArquivo(input))
  const dados = { ...payload(input), arquivo: anexo?.caminho ?? null, nome_arquivo: anexo?.nome ?? null, tamanho_bytes: anexo?.tamanho ?? null }
  let { data, error } = await supabase.from('seguros').insert(dados).select().single()
  if (error && erroColunaPagamento(error.message)) {
    ;({ data, error } = await supabase.from('seguros').insert(semCamposPagamento(dados)).select().single())
  }
  if (error) {
    // O arquivo subiu mas os metadados não: remove o arquivo para não ficar órfão.
    if (anexo) await supabase.storage.from(BUCKET_APOLICES).remove([anexo.caminho])
    throw new Error(error.message)
  }
  return data as Seguro
}

/**
 * Atualiza uma apólice. Se um arquivo novo for enviado, ele substitui
 * o antigo (o antigo é apagado do Storage); sem arquivo novo, o anexo
 * atual é mantido. Passe `removerArquivo: true` para tirar o anexo sem
 * colocar outro no lugar.
 */
export async function atualizarSeguro(
  id: number,
  input: SeguroInput,
  arquivo: File | null,
  removerArquivo: boolean,
  arquivoAtual: string | null,
): Promise<Seguro> {
  let anexo: { caminho: string; nome: string; tamanho: number } | null = null
  if (arquivo) anexo = await enviarArquivoApolice(arquivo, prefixoArquivo(input))
  const novoArquivo = anexo ? anexo.caminho : removerArquivo ? null : arquivoAtual
  const dados: Record<string, unknown> = {
    ...payload(input),
    arquivo: novoArquivo,
    nome_arquivo: anexo ? anexo.nome : removerArquivo ? null : undefined,
    tamanho_bytes: anexo ? anexo.tamanho : removerArquivo ? null : undefined,
  }
  let { data, error } = await supabase.from('seguros').update(dados).eq('id', id).select().single()
  if (error && erroColunaPagamento(error.message)) {
    ;({ data, error } = await supabase.from('seguros').update(semCamposPagamento(dados)).eq('id', id).select().single())
  }
  if (error) {
    if (anexo) await supabase.storage.from(BUCKET_APOLICES).remove([anexo.caminho])
    throw new Error(error.message)
  }
  // Arquivo novo subiu e salvou: apaga o antigo para não ficar órfão.
  if (anexo && arquivoAtual && arquivoAtual !== anexo.caminho) {
    await supabase.storage.from(BUCKET_APOLICES).remove([arquivoAtual])
  }
  if (removerArquivo && arquivoAtual) {
    await supabase.storage.from(BUCKET_APOLICES).remove([arquivoAtual])
  }
  return data as Seguro
}

/** Baixa o PDF da apólice (só quando há arquivo). */
export async function baixarApolice(seguro: Seguro): Promise<Blob> {
  if (!seguro.arquivo) throw new Error('Esta apólice não tem arquivo anexo.')
  const { data, error } = await supabase.storage.from(BUCKET_APOLICES).download(seguro.arquivo)
  if (error || !data) throw new Error(error?.message ?? 'Não consegui baixar o arquivo.')
  return data
}

/** URL temporária para visualizar o PDF em nova aba, sem baixar. */
export async function urlVisualizarApolice(seguro: Seguro): Promise<string> {
  if (!seguro.arquivo) throw new Error('Esta apólice não tem arquivo anexo.')
  const { data, error } = await supabase.storage.from(BUCKET_APOLICES).createSignedUrl(seguro.arquivo, 60 * 10)
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'Não consegui abrir o arquivo.')
  return data.signedUrl
}

/** Exclui o arquivo do Storage (quando há) e os metadados. */
export async function excluirSeguro(seguro: Seguro): Promise<void> {
  if (seguro.arquivo) {
    const { error: erroStorage } = await supabase.storage.from(BUCKET_APOLICES).remove([seguro.arquivo])
    if (erroStorage) throw new Error(erroStorage.message)
  }
  const { error } = await supabase.from('seguros').delete().eq('id', seguro.id)
  if (error) throw new Error(error.message)
}

// ---------------------------------------------------------------- renovação

function parseLocal(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00`)
}

/** Dias daqui até a renovação (negativo = já venceu). Nulo sem data. */
export function diasAteRenovacao(seguro: Seguro, hoje: string = hojeISO()): number | null {
  if (!seguro.data_renovacao) return null
  const diff = parseLocal(seguro.data_renovacao).getTime() - parseLocal(hoje).getTime()
  return Math.round(diff / 86400000)
}

/** Apólices vencendo em até `dias` (padrão 60), incluindo as já vencidas. */
export function renovacoesProximas(seguros: Seguro[], dias: number = 60, hoje: string = hojeISO()): Seguro[] {
  return seguros
    .filter((s) => {
      const d = diasAteRenovacao(s, hoje)
      return d !== null && d <= dias
    })
    .sort((a, b) => String(a.data_renovacao ?? '').localeCompare(String(b.data_renovacao ?? '')))
}

// ---------------------------------------------------------------- leitura do PDF

export interface CampoApolice<T> {
  valor: T | null
  fonte: string | null
}

export interface ApoliceExtraida {
  seguradora: CampoApolice<string>
  numero_apolice: CampoApolice<string>
  tipo: CampoApolice<TipoSeguro>
  cobertura: CampoApolice<string>
  premio: CampoApolice<number>
  inicio_vigencia: CampoApolice<string> // YYYY-MM-DD
  fim_vigencia: CampoApolice<string> // YYYY-MM-DD
  data_renovacao: CampoApolice<string> // YYYY-MM-DD
  paginas: number
  semTexto: boolean
}

export interface LinhaRevisaoApolice {
  rotulo: string
  valor: string
  fonte: string | null
  faltando: boolean
}

function normalizar(texto: string): string {
  return texto.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
}

/** "1.234,56" -> 1234.56 */
function parseMoeda(s: string | undefined | null): number | null {
  if (!s) return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const MESES_PT: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', março: '03', abril: '04', maio: '05',
  junho: '06', julho: '07', agosto: '08', setembro: '09', outubro: '10',
  novembro: '11', dezembro: '12',
}

/** "12/12/2026" -> "2026-12-12" | "12 de dezembro de 2026" -> "2026-12-12" */
function parseData(s: string | undefined | null): string | null {
  if (!s) return null
  const curta = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (curta) return `${curta[3]}-${curta[2]}-${curta[1]}`
  const longa = s
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .match(/^(\d{1,2}) de ([a-z]+) de (\d{4})$/)
  if (longa) {
    const mes = MESES_PT[longa[2]]
    if (!mes) return null
    return `${longa[3]}-${mes}-${longa[1].padStart(2, '0')}`
  }
  return null
}

function campo<T>(valor: T | null, fonte: string | null): CampoApolice<T> {
  return { valor, fonte }
}

function achar(re: RegExp, texto: string): string | null {
  const m = texto.match(re)
  return m ? m[1].trim() : null
}

function acharMoeda(re: RegExp, texto: string): number | null {
  return parseMoeda(achar(re, texto))
}

/** "PORTO SEGURO" -> "Porto Seguro" */
function tituloCaso(nome: string): string {
  const minusculas = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
  return nome
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ')
}

const SEGURADORAS_CONHECIDAS = [
  'Porto Seguro', 'SulAmérica', 'Sulamerica', 'Bradesco Seguros', 'Tokio Marine',
  'Allianz', 'Zurich', 'Liberty Seguros', 'HDI Seguros', 'Mapfre', 'Itaú Seguros',
  'Itau Seguros', 'Caixa Seguradora', 'Azul Seguros', 'Generali', 'Chubb',
  'Sompo Seguros', 'Suhai Seguradora', 'Too Seguros', 'Yelum Seguros',
]

function extrairSeguradora(texto: string): { valor: string | null; fonte: string | null } {
  const rotulada = achar(/Seguradora[:\s]+([A-ZÀ-Ú][A-Za-zÀ-ú& ]{2,60}?)(?:\s*[-–—]|\s*CNPJ|\s*Apólice|\s*$)/i, texto)
  if (rotulada) return { valor: tituloCaso(rotulada), fonte: 'Apólice · Seguradora' }
  for (const nome of SEGURADORAS_CONHECIDAS) {
    if (new RegExp(nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(texto)) {
      return { valor: nome.replace('Sulamerica', 'SulAmérica').replace('Itau', 'Itaú'), fonte: 'Apólice · Cabeçalho' }
    }
  }
  return { valor: null, fonte: null }
}

const DATA_CURTA = String.raw`(\d{2}\/\d{2}\/\d{4})`
const DATA_LONGA = String.raw`(\d{1,2} de [a-zç]+ de \d{4})`

function extrairVigencia(texto: string): { inicio: string | null; fim: string | null; fonte: string | null } {
  const padroes: { re: RegExp; fonte: string }[] = [
    { re: new RegExp(`[Vv]ig[eê]ncia[:\\s]+${DATA_CURTA} a ${DATA_CURTA}`), fonte: 'Apólice · Vigência' },
    { re: new RegExp(`[Vv]ig[eê]ncia[:\\s]+${DATA_LONGA} a ${DATA_LONGA}`, 'i'), fonte: 'Apólice · Vigência' },
    { re: new RegExp(`[Ii]nício de vigência[:\\s]+${DATA_CURTA}.*?[Tt][ée]rmino de vigência[:\\s]+${DATA_CURTA}`), fonte: 'Apólice · Vigência' },
    { re: new RegExp(`das 24h de ${DATA_CURTA} [àa]s 24h de ${DATA_CURTA}`), fonte: 'Apólice · Vigência' },
    { re: new RegExp(`período de vigência[:\\s]+${DATA_CURTA} a ${DATA_CURTA}`, 'i'), fonte: 'Apólice · Vigência' },
  ]
  for (const p of padroes) {
    const m = texto.match(p.re)
    if (m) {
      const inicio = parseData(m[1])
      const fim = parseData(m[2])
      if (inicio && fim) return { inicio, fim, fonte: p.fonte }
    }
  }
  return { inicio: null, fim: null, fonte: null }
}

/** Interpreta o texto extraído de um PDF de apólice e devolve os campos encontrados. */
export function interpretarApolice(textoBruto: string, paginas: number): ApoliceExtraida {
  const texto = normalizar(textoBruto)
  const seg = extrairSeguradora(texto)
  const numero =
    achar(/Apólice (?:nº|n\.?|no)?\s*([\d.\-/]{4,30})/i, texto) ??
    achar(/Número da Apólice[:\s]+([\d.\-/]{4,30})/i, texto) ??
    achar(/Apólice[:\s]+([\d.\-/]{4,30})/i, texto)
  const vig = extrairVigencia(texto)
  const premio =
    acharMoeda(/Prêmio total[:\s]*R\$ ?([\d.]+,\d{2})/i, texto) ??
    acharMoeda(/Prêmio líquido[:\s]*R\$ ?([\d.]+,\d{2})/i, texto) ??
    acharMoeda(/Prêmio[:\s]*R\$ ?([\d.]+,\d{2})/i, texto)
  const cobertura = achar(/Cobertura[s]?(?: contratada[s]?)?\s*:\s*(.{3,120}?)(?:\s*[-–—]|\s*Limite|\s*Prêmio|\s*Franquia|$)/i, texto)
  const tipo: TipoSeguro =
    /incêndio|incendio/i.test(texto) ? 'incendio'
    : /residencial/i.test(texto) ? 'residencial'
    : 'outro'
  const tipoFonte = /incêndio|incendio|residencial/i.test(texto) ? 'Apólice · Cobertura' : null

  return {
    seguradora: campo(seg.valor, seg.fonte),
    numero_apolice: campo(numero, numero ? 'Apólice · Número' : null),
    tipo: campo(tipo, tipoFonte),
    cobertura: campo(cobertura ? tituloCaso(cobertura) : null, cobertura ? 'Apólice · Cobertura' : null),
    premio: campo(premio, premio !== null ? 'Apólice · Prêmio' : null),
    inicio_vigencia: campo(vig.inicio, vig.fonte),
    fim_vigencia: campo(vig.fim, vig.fonte),
    data_renovacao: campo(vig.fim, vig.fonte),
    paginas,
    semTexto: texto.length < 50,
  }
}

/** Lê o PDF da apólice e devolve os campos extraídos (sem salvar nada). */
export async function lerApolice(arquivo: File): Promise<ApoliceExtraida> {
  const { texto, paginas } = await extrairTextoPdf(arquivo)
  return interpretarApolice(texto, paginas)
}

function valorParaTexto(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (typeof valor === 'number') return Number.isInteger(valor) ? String(valor) : valor.toLocaleString('pt-BR')
  return String(valor)
}

function formatarDataBR(iso: string | null): string {
  if (!iso) return '—'
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function formatarReaisSimples(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Linhas da revisão antes de aplicar a leitura ao formulário. */
export function linhasRevisaoApolice(a: ApoliceExtraida): LinhaRevisaoApolice[] {
  const linha = (rotulo: string, valor: string, fonte: string | null): LinhaRevisaoApolice =>
    ({ rotulo, valor, fonte, faltando: valor === '—' })
  return [
    linha('Seguradora', valorParaTexto(a.seguradora.valor), a.seguradora.fonte),
    linha('Número da apólice', valorParaTexto(a.numero_apolice.valor), a.numero_apolice.fonte),
    linha('Tipo', a.tipo.valor === 'incendio' ? 'Incêndio' : a.tipo.valor === 'residencial' ? 'Residencial' : 'Outro', a.tipo.fonte),
    linha('Cobertura', valorParaTexto(a.cobertura.valor), a.cobertura.fonte),
    linha('Prêmio', a.premio.valor === null ? '—' : formatarReaisSimples(a.premio.valor), a.premio.fonte),
    linha('Início da vigência', formatarDataBR(a.inicio_vigencia.valor), a.inicio_vigencia.fonte),
    linha('Fim da vigência', formatarDataBR(a.fim_vigencia.valor), a.fim_vigencia.fonte),
    linha('Data de renovação', formatarDataBR(a.data_renovacao.valor), a.data_renovacao.fonte),
  ]
}


export interface SaldoAssistenciaSeguro {
  saldo: number | null
  validade: string | null
  observacao: string | null
  rotulo: string
}

/** Saldo estruturado; observação antiga só entra se afirmar o saldo. */
export function saldoAssistenciaSeguro(seguro: Partial<Seguro>): SaldoAssistenciaSeguro {
  const observacao = String(seguro.observacao ?? '')
  let saldo = seguro.assistencia_saldo === null || seguro.assistencia_saldo === undefined
    ? null
    : Math.max(0, Number(seguro.assistencia_saldo) || 0)
  if (saldo === null) {
    const m = observacao.match(/saldo[^0-9]{0,30}(\d+)\s*(?:serviço|servico|assistência|assistencia)/i)
      ?? observacao.match(/(\d+)\s*serviço de assistência/i)
    if (m) saldo = Number(m[1])
  }
  const validade = String(seguro.assistencia_validade ?? '').slice(0, 10) || null
  const obs = String(seguro.assistencia_observacao ?? '').trim() || null
  return {
    saldo,
    validade,
    observacao: obs,
    rotulo: saldo === null ? 'Saldo de assistência não informado' : `${saldo} serviço(s) de assistência disponível(is)`,
  }
}
