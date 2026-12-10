// WhatsApp semi-automático — SEM API oficial (a integração com a API do
// WhatsApp Business fica para o futuro).
//
// Como funciona: o sistema monta a mensagem pronta (mesmo modelo dos
// lembretes de e-mail, adaptado para texto simples), o Lucas copia com
// um toque, cola na conversa do WhatsApp e envia. Depois ele marca
// "Registrar envio pelo WhatsApp" aqui — o envio fica registrado em
// envios_lembrete com canal 'whatsapp'.
//
// Por que registrar: a rotina de e-mail confere envios_lembrete por
// cobranca_id + momento + status 'enviado' SEM filtrar por canal. Um
// envio por WhatsApp também evita um e-mail duplicado no mesmo momento
// (e vice-versa). A coluna `canal` tem default 'email', então os
// inserts da rotina de e-mail continuam funcionando sem mudar nada.
import { supabase } from './supabase'
import { formatarData, formatarReais, somarDias } from './formatar'
import { registrarAuditoria } from './auditoria'
import type { MomentoEnvio, PixItem, Row } from './agenda'

export const ROTULO_MOMENTO: Record<MomentoEnvio, string> = {
  antes: 'Antes do vencimento',
  dia: 'No dia do vencimento',
  depois: 'Depois do vencimento',
  manual: 'Manual',
}

export interface DadosMensagemWhats {
  inquilino: string
  imovel: string
  valorTotal: number
  vencimento: string // YYYY-MM-DD
  pix?: PixItem[]
  codigoPortal?: string
  modeloCorpo?: string // config_lembretes.corpo
  assinatura?: string // config_lembretes.assinatura
}

/** Número em pt-BR sem o "R$" — o modelo já traz "R$ {{valor}}" (mesma convenção do e-mail). */
function formatarValor(valor: number): string {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Monta a mensagem pronta para o WhatsApp (texto simples, sem HTML). */
export function montarMensagemWhatsApp(d: DadosMensagemWhats): string {
  const valor = formatarValor(d.valorTotal)
  const venc = formatarData(d.vencimento)
  const pixItens = d.pix ?? []
  const pixTexto = pixItens
    .map((p) => `Pix (${p.descricao} — ${formatarReais(p.valor)}):\n${p.copiaCola}`)
    .join('\n\n')
  const portalUrl = `${window.location.origin}/portal`
  const linhasPortal = d.codigoPortal
    ? `Acompanhe no Portal do Inquilino: ${portalUrl}\nSeu código de acesso: ${d.codigoPortal}`
    : `Acompanhe no Portal do Inquilino: ${portalUrl}`

  const modelo = (d.modeloCorpo ?? '').trim()
  let texto: string
  if (modelo) {
    // Mesmo modelo dos lembretes de e-mail, com os placeholders trocados.
    texto = modelo
      .replaceAll('{{inquilino}}', d.inquilino)
      .replaceAll('{{imovel}}', d.imovel)
      .replaceAll('{{valor}}', valor)
      .replaceAll('{{vencimento}}', venc)
      .replaceAll('{{pix}}', pixTexto || '(Pix ainda não gerado — gere o Pix na aba Boletos & Pix antes de enviar.)')
    if (!modelo.includes('{{pix}}') && pixTexto) texto += `\n\n${pixTexto}`
    if (!pixTexto && !modelo.includes('{{pix}}')) {
      texto += `\n\n(Pix ainda não gerado — gere o Pix na aba Boletos & Pix antes de enviar.)`
    }
  } else {
    texto = `Olá, ${d.inquilino}! Passando para lembrar do aluguel de ${d.imovel}, no valor de ${valor}, com vencimento em ${venc}.`
    if (pixTexto) texto += `\n\n${pixTexto}`
    else texto += `\n\n(Pix ainda não gerado — gere o Pix na aba Boletos & Pix antes de enviar.)`
  }
  texto += `\n\n${linhasPortal}`
  if (d.assinatura?.trim()) texto += `\n\n${d.assinatura.trim()}`
  return texto
}

/**
 * Qual momento vale hoje para uma cobrança (mesma regra da rotina de
 * e-mail): no dia do vencimento, X dias antes ou X dias depois. Fora
 * desses dias, 'manual'.
 */
export function momentoHoje(vencimento: string, config: Row | null, hoje: string): MomentoEnvio {
  const diasAntes = Number(config?.dias_antes ?? 5)
  const diasDepois = Number(config?.dias_depois ?? 1)
  const enviarNoDia = Boolean(config?.enviar_no_dia ?? true)
  const venc = vencimento.slice(0, 10)
  if (enviarNoDia && hoje === venc) return 'dia'
  if (hoje === somarDias(venc, -diasAntes)) return 'antes'
  if (hoje === somarDias(venc, diasDepois)) return 'depois'
  return 'manual'
}

/** Já existe um envio registrado (e-mail ou WhatsApp) para esta cobrança + momento? */
export function jaEnviado(historico: Row[], cobrancaId: number, momento: MomentoEnvio): Row | undefined {
  return historico.find(
    (h) => Number(h.cobranca_id) === cobrancaId && String(h.momento) === momento && String(h.status) === 'enviado',
  )
}

export interface RegistroWhats {
  cobrancaId: number
  contratoId: number
  destinatario: string
  momento: MomentoEnvio
}

/** Registra o envio pelo WhatsApp em envios_lembrete. Devolve null se deu certo, ou a mensagem de erro. */
export async function registrarEnvioWhatsApp(r: RegistroWhats): Promise<string | null> {
  const { error } = await supabase.from('envios_lembrete').insert({
    cobranca_id: r.cobrancaId,
    contrato_id: r.contratoId,
    destinatario: r.destinatario,
    momento: r.momento,
    status: 'enviado',
    canal: 'whatsapp',
  })
  if (error) return 'Não consegui registrar o envio. Tente de novo.'
  await registrarAuditoria('enviar_whatsapp', 'envios_lembrete', r.cobrancaId, `${r.destinatario} — ${ROTULO_MOMENTO[r.momento]}`)
  return null
}

/** Copia um texto para a área de transferência (com alternativa para navegador antigo). */
export async function copiarParaAreaTransferencia(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = texto
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      return ok
    } catch {
      return false
    }
  }
}
