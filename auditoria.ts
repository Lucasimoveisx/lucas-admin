// Trilha de auditoria das operações sensíveis.
import { supabase } from './supabase'

export async function registrarAuditoria(
  acao: string,
  entidade?: string,
  entidadeId?: number,
  detalhe?: string,
) {
  const { data } = await supabase.auth.getUser()
  const user = data.user
  let nome: string | undefined
  if (user) {
    const { data: perfil } = await supabase.from('profiles').select('nome').eq('id', user.id).single()
    nome = (perfil as { nome?: string } | null)?.nome
  }
  await supabase.from('auditoria').insert({
    usuario_id: user?.id ?? null,
    usuario_nome: nome ?? null,
    acao,
    entidade: entidade ?? null,
    entidade_id: entidadeId ?? null,
    detalhe: detalhe ?? null,
  })
}
