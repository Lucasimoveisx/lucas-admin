// Trilha de auditoria e histórico por imóvel.
// A migration 0016 registra automaticamente, por trigger, ações em
// imóvel, contrato, anexo/laudo, chamado, conta, documento, seguro e
// cobrança. Aqui ficam as ações sem alteração nessas tabelas e os
// lançamentos manuais editáveis do histórico.
import { supabase } from './supabase'

export interface ContextoHistorico {
  imovelId?: number
  contratoId?: number
  titulo?: string
  dataEvento?: string
  origem?: string
  chaveUnica?: string
}

const ENTIDADES_COM_TRIGGER = new Set([
  'imoveis', 'contratos', 'anexos_contrato', 'laudos_vistoria', 'chamados',
  'contas_consumo', 'documentos_financeiros', 'seguros', 'cobrancas',
])
const ACOES_COM_TRIGGER = new Set([
  'criar', 'editar', 'excluir', 'salvar', 'ativar', 'desativar', 'encerrar',
  'reajuste', 'baixa', 'cancelar', 'responder', 'fechar', 'gerar_cobranca',
])

async function usuarioAtual() {
  const { data } = await supabase.auth.getUser()
  const user = data.user
  let nome: string | undefined
  if (user) {
    const { data: perfil } = await supabase.from('profiles').select('nome').eq('id', user.id).single()
    nome = (perfil as { nome?: string } | null)?.nome
  }
  return { user, nome }
}

export async function registrarAuditoria(
  acao: string,
  entidade?: string,
  entidadeId?: number,
  detalhe?: string,
  contexto: ContextoHistorico = {},
) {
  // Evita duplicar o que o trigger da migration 0016 já registrou.
  if (entidade && ENTIDADES_COM_TRIGGER.has(entidade) && ACOES_COM_TRIGGER.has(acao)) return
  const { user, nome } = await usuarioAtual()
  const base = {
    usuario_id: user?.id ?? null,
    usuario_nome: nome ?? null,
    acao,
    entidade: entidade ?? null,
    entidade_id: entidadeId ?? null,
    detalhe: detalhe ?? null,
  }
  const { error } = await supabase.from('auditoria').insert({
    ...base,
    imovel_id: contexto.imovelId ?? null,
    contrato_id: contexto.contratoId ?? null,
    data_evento: contexto.dataEvento ?? new Date().toISOString().slice(0, 10),
    titulo: contexto.titulo ?? null,
    origem: contexto.origem ?? 'automatico',
    chave_unica: contexto.chaveUnica ?? null,
  })
  // Antes da migration 0016, preserva a auditoria antiga sem travar a ação.
  if (error && /imovel_id|contrato_id|data_evento|titulo|origem|chave_unica/i.test(error.message)) {
    await supabase.from('auditoria').insert(base)
  }
}

export async function registrarHistoricoManual(input: {
  id?: number
  imovelId: number
  contratoId?: number
  dataEvento: string
  titulo: string
  detalhe?: string
}) {
  const { user, nome } = await usuarioAtual()
  const payload = {
    usuario_id: user?.id ?? null,
    usuario_nome: nome ?? null,
    acao: input.id ? 'editar_historico' : 'registrar_historico',
    entidade: 'historico_imovel',
    entidade_id: input.imovelId,
    detalhe: input.detalhe?.trim() || null,
    imovel_id: input.imovelId,
    contrato_id: input.contratoId ?? null,
    data_evento: input.dataEvento,
    titulo: input.titulo.trim(),
    origem: 'manual',
  }
  return input.id
    ? supabase.from('auditoria').update(payload).eq('id', input.id)
    : supabase.from('auditoria').insert(payload)
}

export async function excluirHistorico(id: number) {
  return supabase.from('auditoria').delete().eq('id', id)
}
