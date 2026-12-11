// Agenda de contatos da administração (Lucas e Alice).
// Telefones e horários da operação: condomínio, síndico, portaria,
// zelador, administração. Só admin vê: locador, inquilino e Portal
// anônimo nunca chegam aqui (RLS na migration 0011).
import { supabase } from './supabase'

export type TipoContato = 'condominio' | 'sindico' | 'portaria' | 'zelador' | 'administracao' | 'outro'

export interface AgendaContato {
  id: number
  nome: string
  tipo: TipoContato
  telefone: string
  telefone2: string | null
  email: string | null
  endereco: string
  horarios: string | null
  imovel_id: number | null
  contrato_id: number | null
  observacao: string | null
  created_at: string
  imovel?: { titulo: string; endereco: string } | null
  contrato?: { inquilino_nome: string; locador_nome: string; imoveis?: { titulo: string } | null } | null
}

export interface NovoContato {
  nome: string
  tipo: TipoContato
  telefone: string
  telefone2: string
  email: string
  endereco: string
  horarios: string
  imovel_id: number | null
  contrato_id: number | null
  observacao: string
}

export const TIPOS_CONTATO: { tipo: TipoContato; rotulo: string; descricao: string }[] = [
  { tipo: 'condominio', rotulo: 'Condomínio', descricao: 'Telefone geral do condomínio.' },
  { tipo: 'sindico', rotulo: 'Síndico', descricao: 'Telefone do síndico (ou da síndica).' },
  { tipo: 'portaria', rotulo: 'Portaria', descricao: 'Telefone da portaria / guarita.' },
  { tipo: 'zelador', rotulo: 'Zelador', descricao: 'Telefone do zelador.' },
  { tipo: 'administracao', rotulo: 'Administração', descricao: 'Administradora do condomínio ou imobiliária.' },
  { tipo: 'outro', rotulo: 'Outro', descricao: 'Qualquer outro contato da operação.' },
]

export const ROTULO_TIPO_CONTATO: Record<TipoContato, string> = {
  condominio: 'Condomínio',
  sindico: 'Síndico',
  portaria: 'Portaria',
  zelador: 'Zelador',
  administracao: 'Administração',
  outro: 'Outro',
}

export function rotuloTipoContato(tipo: string): string {
  return (ROTULO_TIPO_CONTATO as Record<string, string>)[tipo] ?? tipo
}

function textoErro(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message)
  return ''
}

/** Mensagem simples quando a migration 0011 ainda não foi rodada. */
export function erroContatoAmigavel(err: unknown): string {
  const m = textoErro(err)
  if (/agenda_contatos/i.test(m) && (/does not exist|Could not find the table/i.test(m))) {
    return 'A agenda de contatos ainda não existe no banco — rode a migration 0011 no Supabase (SQL Editor).'
  }
  if (/row-level security/i.test(m)) return 'Sem permissão para mexer nos contatos. Fale com o responsável.'
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Verifique a internet e tente de novo.'
  return m || 'Não consegui completar essa ação com os contatos.'
}

const SELECT_CONTATOS =
  '*, imovel:imoveis!imovel_id(titulo,endereco), contrato:contratos!contrato_id(inquilino_nome,locador_nome,imoveis(titulo))'

/** Lista os contatos, em ordem alfabética. */
export async function listarContatos(): Promise<AgendaContato[]> {
  const { data, error } = await supabase
    .from('agenda_contatos')
    .select(SELECT_CONTATOS)
    .order('nome', { ascending: true })
  if (error) throw error
  return (data ?? []) as unknown as AgendaContato[]
}

/** Cria um contato (avulso ou ligado a imóvel/contrato). */
export async function criarContato(novo: NovoContato): Promise<AgendaContato> {
  const { data, error } = await supabase
    .from('agenda_contatos')
    .insert({
      nome: novo.nome.trim(),
      tipo: novo.tipo,
      telefone: novo.telefone.trim(),
      telefone2: novo.telefone2.trim() || null,
      email: novo.email.trim() || null,
      endereco: novo.endereco.trim(),
      horarios: novo.horarios.trim() || null,
      imovel_id: novo.imovel_id,
      contrato_id: novo.contrato_id,
      observacao: novo.observacao.trim() || null,
    })
    .select(SELECT_CONTATOS)
    .single()
  if (error) throw error
  return data as unknown as AgendaContato
}

/** Atualiza um contato existente. */
export async function atualizarContato(id: number, novo: NovoContato): Promise<AgendaContato> {
  const { data, error } = await supabase
    .from('agenda_contatos')
    .update({
      nome: novo.nome.trim(),
      tipo: novo.tipo,
      telefone: novo.telefone.trim(),
      telefone2: novo.telefone2.trim() || null,
      email: novo.email.trim() || null,
      endereco: novo.endereco.trim(),
      horarios: novo.horarios.trim() || null,
      imovel_id: novo.imovel_id,
      contrato_id: novo.contrato_id,
      observacao: novo.observacao.trim() || null,
    })
    .eq('id', id)
    .select(SELECT_CONTATOS)
    .single()
  if (error) throw error
  return data as unknown as AgendaContato
}

/** Exclui um contato. */
export async function excluirContato(id: number): Promise<void> {
  const { error } = await supabase.from('agenda_contatos').delete().eq('id', id)
  if (error) throw error
}
