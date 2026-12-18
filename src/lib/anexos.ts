// Anexos de contrato: os PDFs ficam no Supabase Storage (bucket privado
// "contratos") e os metadados na tabela anexos_contrato. Só a administração
// vê: o bucket e a tabela têm RLS restrito a admins (migration 0005).
// A área do locador, a área do inquilino e o Portal anônimo nunca tocam
// aqui — eles nem têm como listar estes arquivos.
import { supabase } from './supabase'

export const BUCKET_CONTRATOS = 'contratos'

export type TipoAnexo = 'locacao' | 'administracao' | 'intermediacao' | 'termo' | 'laudo_entrada' | 'laudo_saida' | 'contestacao' | 'comprovante_caucao' | 'apolice' | 'boleto_seguro' | 'comprovante_seguro' | 'boleto_condominio' | 'conta_consumo' | 'manual' | 'demonstrativo' | 'outro'
export type StatusAssinatura = 'assinado' | 'aguardando_assinatura' | 'nao_aplicavel'

export const ROTULO_TIPO_ANEXO: Record<TipoAnexo, string> = {
  locacao: 'Locação',
  administracao: 'Administração',
  intermediacao: 'Intermediação',
  termo: 'Termo',
  laudo_entrada: 'Laudo de vistoria — entrada',
  laudo_saida: 'Laudo de vistoria — saída',
  contestacao: 'Apontamentos pós-entrega/manutenção',
  comprovante_caucao: 'Comprovante de caução',
  apolice: 'Apólice do seguro',
  boleto_seguro: 'Boleto do seguro',
  comprovante_seguro: 'Comprovante de pagamento do seguro',
  boleto_condominio: 'Boleto do condomínio',
  conta_consumo: 'Conta de consumo (energia/água/gás)',
  manual: 'Manual de boas-vindas',
  demonstrativo: 'Demonstrativo',
  outro: 'Outro',
}

/** Categorias da pasta completa do imóvel (ordem de exibição). */
export const CATEGORIAS_PASTA = ['Contratos', 'Vistoria', 'Seguro', 'Boletos e comprovantes', 'Outros'] as const
export type CategoriaPasta = (typeof CATEGORIAS_PASTA)[number]

export function categoriaDoAnexo(tipo: TipoAnexo): CategoriaPasta {
  if (tipo === 'locacao' || tipo === 'administracao' || tipo === 'intermediacao' || tipo === 'termo') return 'Contratos'
  if (tipo === 'laudo_entrada' || tipo === 'laudo_saida' || tipo === 'contestacao') return 'Vistoria'
  if (tipo === 'apolice' || tipo === 'boleto_seguro' || tipo === 'comprovante_seguro') return 'Seguro'
  if (tipo === 'comprovante_caucao' || tipo === 'boleto_condominio' || tipo === 'conta_consumo' || tipo === 'demonstrativo') return 'Boletos e comprovantes'
  return 'Outros'
}

export interface AnexoContrato {
  id: number
  contrato_id: number | null
  inquilino_nome: string
  tipo_documento: TipoAnexo
  nome_arquivo: string
  caminho: string
  tamanho_bytes: number | null
  created_at: string
  assinatura_status?: StatusAssinatura | null
  assinantes?: string | null
  assinatura_data?: string | null
  assinatura_plataforma?: string | null
  assinatura_observacao?: string | null
  titulo?: string | null
  observacao?: string | null
}

function textoErro(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message)
  return ''
}

/** Erro em português simples; avisa quando a migration 0005 ainda não foi rodada. */
export function erroAnexoAmigavel(err: unknown): string {
  const m = textoErro(err)
  if (/Bucket not found/i.test(m)) {
    return 'O armazenamento de contratos ainda não foi criado — rode a migration 0005 no Supabase (SQL Editor).'
  }
  if (/anexos_contrato/i.test(m) && (/does not exist|Could not find the table/i.test(m))) {
    return 'A tabela de anexos ainda não existe — rode a migration 0005 no Supabase (SQL Editor).'
  }
  if (/row-level security/i.test(m)) return 'Sem permissão para mexer nos anexos. Fale com o responsável.'
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Verifique a internet e tente de novo.'
  return m || 'Não consegui completar essa ação com os anexos.'
}

function sanitizarParte(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'inquilino'
}

/** Lista todos os anexos (só admin chega aqui). */
export async function listarAnexos(): Promise<AnexoContrato[]> {
  const { data, error } = await supabase
    .from('anexos_contrato')
    .select('*')
    .order('inquilino_nome')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as AnexoContrato[]
}

/** Envia o PDF para o Storage e grava os metadados. Devolve o anexo criado. */
export async function enviarAnexo(input: {
  arquivo: File
  tipo: TipoAnexo
  inquilino_nome: string
  contrato_id: number | null
  titulo?: string
  observacao?: string
}): Promise<AnexoContrato> {
  const pasta = sanitizarParte(input.inquilino_nome)
  const extBruta = (input.arquivo.name.match(/\.([^.]+)$/)?.[1] ?? 'pdf').toLowerCase()
  const ext = ['pdf', 'jpg', 'jpeg', 'png'].includes(extBruta) ? extBruta : 'pdf'
  const nome = sanitizarParte(input.arquivo.name.replace(/\.[^.]+$/, '')) || 'documento'
  const caminho = `${pasta}/${Date.now()}-${nome}.${ext}`
  const { error: erroUpload } = await supabase.storage
    .from(BUCKET_CONTRATOS)
    .upload(caminho, input.arquivo, { contentType: input.arquivo.type || (ext === 'pdf' ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}`), upsert: false })
  if (erroUpload) throw new Error(erroUpload.message)
  const { data, error } = await supabase
    .from('anexos_contrato')
    .insert({
      contrato_id: input.contrato_id,
      inquilino_nome: input.inquilino_nome.trim(),
      tipo_documento: input.tipo,
      nome_arquivo: input.arquivo.name,
      caminho,
      tamanho_bytes: input.arquivo.size,
      titulo: input.titulo?.trim() || null,
      observacao: input.observacao?.trim() || null,
    })
    .select()
    .single()
  if (error) {
    // O arquivo subiu mas os metadados não: remove o arquivo para não ficar órfão.
    await supabase.storage.from(BUCKET_CONTRATOS).remove([caminho])
    throw new Error(error.message)
  }
  return data as AnexoContrato
}

/** Baixa o PDF do Storage. */
export async function baixarAnexo(anexo: AnexoContrato): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET_CONTRATOS).download(anexo.caminho)
  if (error || !data) throw new Error(error?.message ?? 'Não consegui baixar o arquivo.')
  return data
}

/** Exclui o arquivo do Storage e os metadados. */
export async function excluirAnexo(anexo: AnexoContrato): Promise<void> {
  const { error: erroStorage } = await supabase.storage.from(BUCKET_CONTRATOS).remove([anexo.caminho])
  if (erroStorage) throw new Error(erroStorage.message)
  const { error } = await supabase.from('anexos_contrato').delete().eq('id', anexo.id)
  if (error) throw new Error(error.message)
}

/** Vincula um anexo já salvo a um contrato (depois que o contrato é criado). */
export async function vincularAnexoContrato(anexoId: number, contratoId: number | null): Promise<void> {
  const { error } = await supabase.from('anexos_contrato').update({ contrato_id: contratoId }).eq('id', anexoId)
  if (error) throw new Error(error.message)
}

/** URL assinada temporária para visualizar o documento no navegador. */
export async function urlVisualizarAnexo(anexo: AnexoContrato): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_CONTRATOS).createSignedUrl(anexo.caminho, 60 * 10)
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'Não consegui abrir o documento.')
  return data.signedUrl
}

/** Edita título, tipo, observação e vínculo do documento (controle do Lucas). */
export async function atualizarAnexo(id: number, dados: {
  titulo?: string | null
  tipo_documento?: TipoAnexo
  observacao?: string | null
  contrato_id?: number | null
}): Promise<void> {
  const { error } = await supabase.from('anexos_contrato').update(dados).eq('id', id)
  if (error) throw new Error(error.message)
}
