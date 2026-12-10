// Portal do Inquilino (acesso sem login, só com o código do contrato).
// Os dados vêm da função consultar_portal (migration 0004), que roda no
// servidor e devolve SOMENTE os dados daquele contrato. O navegador
// nunca lê as tabelas direto — as policies não permitem acesso anônimo.
//
// Limitação conhecida: o código tem 6 caracteres e o bloqueio após 5
// tentativas erradas é local ao navegador (src/lib/bloqueio.ts). Não
// prometa proteção que não existe: o código é um atalho prático, não
// uma senha forte. Para abrir chamado, a inquilina usa a área logada
// (por convite), que já funciona.
import { supabase } from './supabase'

export interface ContratoPortal {
  id: number
  inquilino_nome: string
  inicio: string
  fim: string
  dia_vencimento: number
  aluguel: number
  status: string
  imovel_titulo: string
  imovel_endereco: string
  imovel_tipo: string
}

export interface CobrancaPortal {
  id: number
  competencia: string
  tipo: string
  descricao: string
  valor: number
  vencimento: string
  status: string
  pago_em: string | null
  forma_pagamento: string | null
}

export interface BoletoPortal {
  id: number
  cobranca_id: number | null
  beneficiario: string
  valor: number
  vencimento: string
  chave_pix: string | null
  tipo_chave_pix: string | null
  cidade: string | null
  pix_copia_cola: string | null
  status: string
}

export interface ChamadoPortal {
  id: number
  protocolo: string
  tipo: string
  titulo: string
  prioridade: string
  status: string
  responsavel_lei: string | null
  created_at: string
}

export interface DadosPortal {
  contrato: ContratoPortal
  cobrancas: CobrancaPortal[]
  boletos: BoletoPortal[]
  chamados: ChamadoPortal[]
}

/** Consulta o portal pelo código: devolve os dados do contrato ou null se o código não existir. */
export async function consultarPortal(codigo: string): Promise<DadosPortal | null> {
  const { data, error } = await supabase.rpc('consultar_portal', { p_codigo: codigo.trim().toUpperCase() })
  if (error) throw new Error(error.message)
  return (data as DadosPortal | null) ?? null
}
