// Convites: o Lucas gera um código e a pessoa cria a própria conta.
// O código vale 7 dias, só pode ser usado uma vez, e o papel vem do
// convite — ninguém escolhe ser admin sozinho. A validação e o resgate
// acontecem no servidor (funções consultar_convite / resgatar_convite
// na migration 0002); aqui só há geração de código, status e links.
import { supabase, type Papel } from './supabase'

export type { Papel }

export type StatusConvite = 'pendente' | 'usado' | 'expirado' | 'revogado'

export interface Convite {
  id: number
  codigo: string
  papel: Papel
  email_permitido: string | null
  nome_sugerido: string | null
  contrato_id: number | null
  imovel_id: number | null
  expira_em: string
  usado_em: string | null
  usado_por: string | null
  revogado: boolean
  criado_por: string | null
  created_at: string
}

export interface ConviteValido {
  papel: Papel
  email_permitido: string | null
  expira_em: string
  status: StatusConvite
  contrato_id: number | null
  imovel_id: number | null
}

const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // sem 0/O/1/I/L

/** Código de 8 caracteres, gerado no navegador com aleatoriedade criptográfica. */
export function gerarCodigoConvite(tamanho = 8): string {
  const bytes = new Uint8Array(tamanho)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => ALFABETO_CODIGO[b % ALFABETO_CODIGO.length]).join('')
}

/** Código do Portal do Inquilino: 6 caracteres, sem 0/O/1/I/L para não confundir na digitação. */
export function gerarCodigoPortal(): string {
  return gerarCodigoConvite(6)
}

export function statusConvite(c: Pick<Convite, 'revogado' | 'usado_em' | 'expira_em'>): StatusConvite {
  if (c.revogado) return 'revogado'
  if (c.usado_em) return 'usado'
  if (new Date(c.expira_em).getTime() <= Date.now()) return 'expirado'
  return 'pendente'
}

export function linkConvite(codigo: string): string {
  return `${window.location.origin}/convite/${codigo.toUpperCase()}`
}

export function validarSenha(senha: string): string | null {
  if (senha.length < 8) return 'A senha precisa ter no mínimo 8 caracteres.'
  if (!/[A-Za-z]/.test(senha)) return 'A senha precisa ter pelo menos uma letra.'
  if (!/[0-9]/.test(senha)) return 'A senha precisa ter pelo menos um número.'
  return null
}

export const ROTULO_PAPEL: Record<Papel, string> = {
  admin: 'Administração (Lucas e Alice)',
  locador: 'Proprietário (locador)',
  inquilino: 'Inquilino(a)',
}

/** Consulta pública: devolve só papel, e-mail permitido, expiração e status. */
export async function consultarConvite(codigo: string): Promise<ConviteValido | null> {
  const { data, error } = await supabase.rpc('consultar_convite', { p_codigo: codigo.trim().toUpperCase() })
  if (error) throw new Error(error.message)
  const linha = (data as ConviteValido[] | null)?.[0]
  return linha ?? null
}

/** Resgata o convite no servidor: cria o profile com o papel do convite. */
export async function resgatarConvite(codigo: string, nome: string, telefone: string): Promise<Papel> {
  const { data, error } = await supabase.rpc('resgatar_convite', {
    p_codigo: codigo.trim().toUpperCase(),
    p_nome: nome.trim(),
    p_telefone: telefone.trim(),
  })
  if (error) throw new Error(error.message)
  return data as Papel
}

export async function listarConvites(): Promise<Convite[]> {
  const { data, error } = await supabase.from('convites').select('*').order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as Convite[]
}

export async function criarConvite(input: {
  papel: Papel
  email_permitido?: string | null
  nome_sugerido?: string | null
  contrato_id?: number | null
  imovel_id?: number | null
  criado_por?: string | null
}): Promise<Convite> {
  // Em caso de colisão de código (raro), gera outro e tenta de novo.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoConvite()
    const { data, error } = await supabase
      .from('convites')
      .insert({
        codigo,
        papel: input.papel,
        email_permitido: input.email_permitido?.trim() ? input.email_permitido.trim().toLowerCase() : null,
        nome_sugerido: input.nome_sugerido?.trim() || null,
        contrato_id: input.contrato_id ?? null,
        imovel_id: input.imovel_id ?? null,
        criado_por: input.criado_por ?? null,
      })
      .select()
      .single()
    if (!error && data) return data as Convite
    if (error && !error.message.includes('duplicate') && !error.code?.includes('23505')) {
      throw new Error(error.message)
    }
  }
  throw new Error('Não consegui gerar um código único. Tente de novo.')
}

export async function revogarConvite(id: number): Promise<void> {
  const { error } = await supabase.from('convites').update({ revogado: true }).eq('id', id)
  if (error) throw new Error(error.message)
}

export function copiarTexto(texto: string): void {
  void navigator.clipboard?.writeText(texto)
}

export function linkEmailConvite(convite: Convite): string {
  const assunto = encodeURIComponent('Seu acesso — Administração de Locações (Lucas Imóveis X)')
  const corpo = encodeURIComponent(
    `Olá${convite.nome_sugerido ? `, ${convite.nome_sugerido}` : ''}!\n\n` +
      `Você foi convidado(a) para acessar o sistema de administração de locações como ${ROTULO_PAPEL[convite.papel]}.\n\n` +
      `Crie sua conta com este link (vale 7 dias, uso único):\n${linkConvite(convite.codigo)}\n\n` +
      `Código: ${convite.codigo}\n\n` +
      `Se o link não abrir, copie o código e cole em ${window.location.origin}/cadastro`
  )
  const destino = convite.email_permitido ? `mailto:${convite.email_permitido}` : 'mailto:'
  return `${destino}?subject=${assunto}&body=${corpo}`
}
