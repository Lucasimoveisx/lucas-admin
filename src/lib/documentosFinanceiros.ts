// Contas e comprovantes mensais: as contas (boleto do condomínio, guia
// do IPTU, etc.) e os comprovantes de pagamento de tudo, guardados por
// contrato e por mês (competência YYYY-MM), com ou sem arquivo anexo.
// Só a administração vê: o bucket e a tabela têm RLS restrito a admins
// (migration 0009). A área do locador, a área do inquilino e o Portal
// anônimo nunca tocam aqui — eles nem têm como listar estes arquivos.
// O relatório demonstrativo é montado aqui a partir das cobranças e
// destes documentos; nada do relatório é salvo em tabela.
import { supabase } from './supabase'
import { taxaAdministracao } from './proporcional'

export const BUCKET_DOCUMENTOS_FINANCEIROS = 'documentos-financeiros'

export type TipoDocumentoFinanceiro = 'conta' | 'comprovante'

export const ROTULO_TIPO_DOCUMENTO_FINANCEIRO: Record<TipoDocumentoFinanceiro, string> = {
  conta: 'Conta',
  comprovante: 'Comprovante',
}

export interface DocumentoFinanceiro {
  id: number
  contrato_id: number
  cobranca_id: number | null
  competencia: string
  tipo: TipoDocumentoFinanceiro
  descricao: string
  valor: number
  data: string
  caminho: string | null
  nome_arquivo: string | null
  tamanho_bytes: number | null
  vencimento?: string | null
  valor_ordinario?: number | null
  valor_fundo_reserva?: number | null
  responsavel?: string | null
  observacao?: string | null
  created_at: string
}

type Row = Record<string, unknown>

function textoErro(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message)
  return ''
}

/** Erro em português simples; avisa quando a migration 0009 ainda não foi rodada. */
export function erroDocumentoAmigavel(err: unknown): string {
  const m = textoErro(err)
  if (/Bucket not found/i.test(m)) {
    return 'O armazenamento de contas e comprovantes ainda não foi criado — rode a migration 0009 no Supabase (SQL Editor).'
  }
  if (/documentos_financeiros/i.test(m) && (/does not exist|Could not find the table/i.test(m))) {
    return 'A tabela de contas e comprovantes ainda não existe — rode a migration 0009 no Supabase (SQL Editor).'
  }
  if (/row-level security/i.test(m)) return 'Sem permissão para mexer nos documentos. Fale com o responsável.'
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Verifique a internet e tente de novo.'
  return m || 'Não consegui completar essa ação com os documentos.'
}

function sanitizarParte(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'documento'
}

/** Lista os documentos de um contrato (ou de todos, sem filtro). */
export async function listarDocumentos(contratoId?: number): Promise<DocumentoFinanceiro[]> {
  let q = supabase.from('documentos_financeiros').select('*').order('competencia', { ascending: false }).order('data', { ascending: false })
  if (contratoId) q = q.eq('contrato_id', contratoId)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []) as DocumentoFinanceiro[]
}

/**
 * Salva uma conta ou comprovante. O arquivo é OPCIONAL: dá para preencher
 * só os dados (tipo, descrição, valor, data) sem anexar nada, e dá para
 * anexar o arquivo junto com os dados. Devolve o documento criado.
 */
export async function enviarDocumento(input: {
  arquivo: File | null
  contrato_id: number
  cobranca_id: number | null
  competencia: string
  tipo: TipoDocumentoFinanceiro
  descricao: string
  valor: number
  data: string
  vencimento?: string
  valor_ordinario?: number | null
  valor_fundo_reserva?: number | null
  responsavel?: string
  observacao?: string
}): Promise<DocumentoFinanceiro> {
  let caminho: string | null = null
  let nomeArquivo: string | null = null
  let tamanho: number | null = null
  if (input.arquivo) {
    const nome = sanitizarParte(input.arquivo.name.replace(/\.[^.]+$/, '')) || 'documento'
    const ext = (input.arquivo.name.match(/\.([^.]+)$/)?.[1] ?? 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf'
    caminho = `contrato-${input.contrato_id}/${input.competencia}/${Date.now()}-${nome}.${ext}`
    const { error: erroUpload } = await supabase.storage
      .from(BUCKET_DOCUMENTOS_FINANCEIROS)
      .upload(caminho, input.arquivo, { contentType: input.arquivo.type || undefined, upsert: false })
    if (erroUpload) throw new Error(erroUpload.message)
    nomeArquivo = input.arquivo.name
    tamanho = input.arquivo.size
  }
  const payload: Record<string, unknown> = {
      contrato_id: input.contrato_id,
      cobranca_id: input.cobranca_id,
      competencia: input.competencia,
      tipo: input.tipo,
      descricao: input.descricao.trim(),
      valor: input.valor,
      data: input.data,
      caminho,
      nome_arquivo: nomeArquivo,
      tamanho_bytes: tamanho,
      vencimento: input.vencimento || null,
      valor_ordinario: input.valor_ordinario ?? null,
      valor_fundo_reserva: input.valor_fundo_reserva ?? null,
      responsavel: input.responsavel || null,
      observacao: input.observacao?.trim() || null,
    }
  let { data, error } = await supabase.from('documentos_financeiros').insert(payload).select().single()
  if (error && /vencimento|valor_ordinario|valor_fundo_reserva|responsavel|observacao|column|schema cache/i.test(error.message)) {
    for (const campo of ['vencimento','valor_ordinario','valor_fundo_reserva','responsavel','observacao']) delete payload[campo]
    ;({ data, error } = await supabase.from('documentos_financeiros').insert(payload).select().single())
  }
  if (error) {
    // O arquivo subiu mas os metadados não: remove o arquivo para não ficar órfão.
    if (caminho) await supabase.storage.from(BUCKET_DOCUMENTOS_FINANCEIROS).remove([caminho])
    throw new Error(error.message)
  }
  return data as DocumentoFinanceiro
}

/** Baixa o arquivo anexo de um documento (só quando há arquivo). */
export async function baixarDocumento(doc: DocumentoFinanceiro): Promise<Blob> {
  if (!doc.caminho) throw new Error('Este documento não tem arquivo anexo.')
  const { data, error } = await supabase.storage.from(BUCKET_DOCUMENTOS_FINANCEIROS).download(doc.caminho)
  if (error || !data) throw new Error(error?.message ?? 'Não consegui baixar o arquivo.')
  return data
}

/** Exclui o arquivo do Storage (quando há) e os metadados. */
export async function excluirDocumento(doc: DocumentoFinanceiro): Promise<void> {
  if (doc.caminho) {
    const { error: erroStorage } = await supabase.storage.from(BUCKET_DOCUMENTOS_FINANCEIROS).remove([doc.caminho])
    if (erroStorage) throw new Error(erroStorage.message)
  }
  const { error } = await supabase.from('documentos_financeiros').delete().eq('id', doc.id)
  if (error) throw new Error(error.message)
}

// ---------------------------------------------------------------- relatório
// O demonstrativo é montado na hora, a partir das cobranças do contrato e
// dos documentos anexados no período. Nada é salvo em tabela: o admin
// gera, confere e exporta o PDF quando quiser.

const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** '2027-01' -> 'janeiro/2027'. */
export function rotuloMes(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  if (!ano || !mes || mes < 1 || mes > 12) return competencia
  return `${MESES_PT[mes - 1]}/${ano}`
}

/** Lista os meses YYYY-MM de `inicio` a `fim`, inclusive. */
export function mesesEntre(inicio: string, fim: string): string[] {
  const [ai, mi] = inicio.split('-').map(Number)
  const [af, mf] = fim.split('-').map(Number)
  if (!ai || !mi || !af || !mf) return []
  const lista: string[] = []
  let ano = ai
  let mes = mi
  while (ano < af || (ano === af && mes <= mf)) {
    lista.push(`${ano}-${String(mes).padStart(2, '0')}`)
    mes += 1
    if (mes > 12) { mes = 1; ano += 1 }
    if (lista.length > 120) break // trava de segurança: no máximo 10 anos
  }
  return lista
}

export interface LinhaRelatorio {
  competencia: string
  aluguel: number
  condominio: number
  iptu: number
  consumo: number
  outros: number
  total: number
  pago: number
  pendente: number
  taxa: number
  liquido: number
  situacao: 'Pago' | 'Parcial' | 'Pendente' | 'Sem cobrança'
}

export interface RelatorioDemonstrativo {
  linhas: LinhaRelatorio[]
  totais: Omit<LinhaRelatorio, 'competencia' | 'situacao'>
  documentos: DocumentoFinanceiro[]
}

const STATUS_PAGO = ['pago', 'recebido', 'baixado']

/**
 * Monta o demonstrativo de um contrato de locação para o período.
 * A taxa de administração usa a mesma regra do resto do sistema: 10%
 * (ou o % do contrato) só a partir do Nº aluguel recebido — contando,
 * em ordem, os aluguéis com baixa registrada, para o valor da taxa de
 * cada mês ser o do mês certo e não o de hoje.
 */
export function montarRelatorio(
  contrato: Row,
  cobrancasDoContrato: Row[],
  documentosDoContrato: DocumentoFinanceiro[],
  inicio: string,
  fim: string,
): RelatorioDemonstrativo {
  const meses = mesesEntre(inicio, fim)
  const aPartir = Number(contrato.taxa_a_partir_do_aluguel ?? 2)
  const pct = Number(contrato.taxa_admin_pct ?? 10)
  // Aluguéis pagos em ordem de competência: a contagem acumulada diz
  // qual aluguel recebido é cada mês (1º, 2º, ...).
  const alugueisPagos = cobrancasDoContrato
    .filter((c) => String(c.tipo) === 'aluguel' && STATUS_PAGO.includes(String(c.status)) && String(c.competencia) >= inicio && String(c.competencia) <= fim)
    .map((c) => String(c.competencia))
    .sort()

  const linhas: LinhaRelatorio[] = meses.map((comp) => {
    const doMes = cobrancasDoContrato.filter((c) => String(c.competencia) === comp && String(c.status) !== 'cancelado')
    const somaTipo = (tipo: string) => doMes.filter((c) => String(c.tipo) === tipo).reduce((s, c) => s + Number(c.valor ?? 0), 0)
    const aluguel = somaTipo('aluguel')
    const condominio = somaTipo('condominio')
    const iptu = somaTipo('iptu')
    const consumo = somaTipo('consumo')
    const outros = doMes.filter((c) => !['aluguel', 'condominio', 'iptu', 'consumo'].includes(String(c.tipo))).reduce((s, c) => s + Number(c.valor ?? 0), 0)
    const total = Number((aluguel + condominio + iptu + consumo + outros).toFixed(2))
    const pago = doMes.filter((c) => STATUS_PAGO.includes(String(c.status))).reduce((s, c) => s + Number(c.valor ?? 0), 0)
    const pendente = Number((total - pago).toFixed(2))
    // Aluguel pago neste mês e quantos aluguéis já foram pagos até ele.
    const aluguelPago = doMes.filter((c) => String(c.tipo) === 'aluguel' && STATUS_PAGO.includes(String(c.status))).reduce((s, c) => s + Number(c.valor ?? 0), 0)
    const ordem = alugueisPagos.filter((m) => m <= comp).length
    const taxa = taxaAdministracao(aluguelPago, ordem, aPartir, pct).taxa
    const liquido = Number((pago - taxa).toFixed(2))
    const situacao: LinhaRelatorio['situacao'] =
      total <= 0 ? 'Sem cobrança' : pago >= total ? 'Pago' : pago > 0 ? 'Parcial' : 'Pendente'
    return { competencia: comp, aluguel, condominio, iptu, consumo, outros, total, pago, pendente, taxa, liquido, situacao }
  })

  const somar = (campo: keyof Omit<LinhaRelatorio, 'competencia' | 'situacao'>) =>
    Number(linhas.reduce((s, l) => s + Number(l[campo] ?? 0), 0).toFixed(2))
  const totais = {
    aluguel: somar('aluguel'),
    condominio: somar('condominio'),
    iptu: somar('iptu'),
    consumo: somar('consumo'),
    outros: somar('outros'),
    total: somar('total'),
    pago: somar('pago'),
    pendente: somar('pendente'),
    taxa: somar('taxa'),
    liquido: somar('liquido'),
  }
  const documentos = documentosDoContrato
    .filter((d) => d.competencia >= inicio && d.competencia <= fim)
    .sort((a, b) => (a.competencia + (a.data ?? '')).localeCompare(b.competencia + (b.data ?? '')))
  return { linhas, totais, documentos }
}
