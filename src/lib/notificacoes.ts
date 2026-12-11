// Central de notificações da administração (Lucas e Alice).
// Só admin vê: locador, inquilino e Portal anônimo nunca chegam aqui.
// A notificação nasce sozinha por trigger em `chamados` (migration
// 0010) — nenhum código de tela precisa criar notificação à mão.
import { supabase } from './supabase'

export type TipoNotificacao = 'novo_chamado'

export interface Notificacao {
  id: number
  tipo: TipoNotificacao
  titulo: string
  mensagem: string
  contrato_id: number | null
  chamado_id: number | null
  lida: boolean
  created_at: string
  chamado?: { protocolo: string; tipo: string; titulo: string; status: string } | null
  contrato?: { inquilino_nome: string; imoveis?: { titulo: string } | null } | null
}

export interface ConfigNotificacao {
  tipo: string
  ativo: boolean
  descricao: string
}

// Tipos conhecidos (a tabela aceita outros no futuro sem mudar nada).
export const TIPOS_NOTIFICACAO: { tipo: TipoNotificacao; rotulo: string; descricao: string }[] = [
  {
    tipo: 'novo_chamado',
    rotulo: 'Novo chamado de manutenção',
    descricao: 'Avisa quando a inquilina (ou o proprietário) abre um novo chamado. Não avisa quando quem abre é a própria administração.',
  },
]

export const ROTULO_TIPO_NOTIFICACAO: Record<TipoNotificacao, string> = {
  novo_chamado: 'Novo chamado',
}

export function rotuloTipoNotificacao(tipo: string): string {
  return (ROTULO_TIPO_NOTIFICACAO as Record<string, string>)[tipo] ?? tipo
}

export function rotuloTipoChamado(tipo: string): string {
  const mapa: Record<string, string> = {
    manutencao: 'Manutenção',
    financeiro: 'Financeiro',
    contrato: 'Contrato',
    documentos: 'Documentos',
    vistoria: 'Vistoria',
    vizinhanca: 'Vizinhança',
  }
  return mapa[tipo] ?? tipo
}

export function rotuloStatusChamado(status: string): string {
  const mapa: Record<string, string> = {
    aberto: 'Aberto',
    em_analise: 'Em análise',
    direcionado: 'Direcionado',
    aguardando_retorno: 'Aguardando retorno',
    resolvido: 'Resolvido',
    fechado: 'Fechado',
  }
  return mapa[status] ?? status
}

/** Lista as notificações, mais recentes primeiro (limite 200). */
export async function listarNotificacoes(): Promise<Notificacao[]> {
  const { data, error } = await supabase
    .from('notificacoes')
    .select('*, chamado:chamados!chamado_id(protocolo,tipo,titulo,status), contrato:contratos!contrato_id(inquilino_nome,imoveis(titulo))')
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return (data ?? []) as unknown as Notificacao[]
}

/** Quantas notificações ainda não foram lidas (para o selo na aba). */
export async function contarNaoLidas(): Promise<number> {
  const { count, error } = await supabase
    .from('notificacoes')
    .select('id', { count: 'exact', head: true })
    .eq('lida', false)
  if (error) throw error
  return count ?? 0
}

/** Marca uma notificação como lida. */
export async function marcarComoLida(id: number): Promise<void> {
  const { error } = await supabase.from('notificacoes').update({ lida: true }).eq('id', id)
  if (error) throw error
}

/** Marca todas as não lidas como lidas. */
export async function marcarTodasComoLidas(): Promise<void> {
  const { error } = await supabase.from('notificacoes').update({ lida: true }).eq('lida', false)
  if (error) throw error
}

/** Exclui uma notificação. */
export async function excluirNotificacao(id: number): Promise<void> {
  const { error } = await supabase.from('notificacoes').delete().eq('id', id)
  if (error) throw error
}

/** Lê os interruptores de cada tipo (linha ausente = ligado). */
export async function listarConfigNotificacoes(): Promise<ConfigNotificacao[]> {
  const { data, error } = await supabase.from('config_notificacoes').select('*').order('tipo')
  if (error) throw error
  return (data ?? []) as ConfigNotificacao[]
}

/** Liga ou desliga um tipo de notificação. */
export async function salvarConfigNotificacao(tipo: string, ativo: boolean): Promise<void> {
  const { error } = await supabase
    .from('config_notificacoes')
    .upsert({ tipo, ativo, updated_at: new Date().toISOString() }, { onConflict: 'tipo' })
  if (error) throw error
}

/** Mensagem simples quando a migration 0010 ainda não foi rodada. */
export function erroNotificacaoAmigavel(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '')
  if (/notificacoes|config_notificacoes/i.test(msg) && /does not exist|relation|42P01|PGRST205/i.test(msg)) {
    return 'As notificações ainda não foram criadas no banco — rode a migration 0010 no Supabase (SQL Editor). Enquanto isso, nada aqui pode ser carregado.'
  }
  return `Não consegui carregar as notificações. ${msg}`
}
