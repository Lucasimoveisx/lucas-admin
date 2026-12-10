// Montagem do e-mail de lembrete para a PRÉVIA no painel (aba Lembretes).
// É o espelho, no navegador, da montagem que a Edge Function
// supabase/functions/enviar-lembretes faz no servidor — ao mudar o
// layout num lugar, mude no outro também. A diferença é só a origem
// do QR Code: aqui ele já vem pronto (gerado no navegador com a mesma
// lib `qrcode`); lá, a função gera na hora de enviar.

import { formatarReais, formatarData } from './formatar'

const PORTAL_URL = 'https://lucas-admin.vercel.app/portal'

export const ROTULO_TIPO_COBRANCA: Record<string, string> = {
  aluguel: 'Aluguel',
  condominio: 'Condomínio',
  iptu: 'IPTU',
  consumo: 'Consumo',
  outros: 'Outros',
}

export interface ConfigLembretePreview {
  assunto: string
  corpo: string
  assinatura: string
}

export interface ItemFaturaPreview {
  tipo: string
  descricao: string
  valor: number
  status: string
}

export interface DadosEmailPreview {
  inquilino: string
  imovel: string
  competencia: string
  vencimento: string // YYYY-MM-DD
  itens: ItemFaturaPreview[]
  totalAPagar: number
  pix: string | null
  qrDataUrl: string | null
  codigoPortal: string | null
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Troca {{inquilino}}, {{imovel}}, {{valor}}, {{vencimento}} e {{pix}}. */
export function aplicarModeloLembrete(
  texto: string,
  vars: Record<string, string>,
): string {
  let out = texto
  for (const [chave, valor] of Object.entries(vars)) {
    out = out.split(`{{${chave}}}`).join(valor)
  }
  return out
}

/** Devolve { assunto, html } exatamente como a inquilina vai receber. */
export function montarEmailPreview(
  cfg: ConfigLembretePreview,
  dados: DadosEmailPreview,
): { assunto: string; html: string } {
  // "2.240,00" sem o "R$": o modelo do e-mail já traz o "R$".
  const valorFmt = Number(dados.totalAPagar).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const vars = {
    inquilino: dados.inquilino,
    imovel: dados.imovel,
    valor: valorFmt,
    vencimento: formatarData(dados.vencimento),
    pix: dados.pix ?? 'Pix ainda não gerado — gere o boleto no painel.',
  }
  const assunto = aplicarModeloLembrete(cfg.assunto, vars)
  const corpo = aplicarModeloLembrete(cfg.corpo, vars)

  const linhas = dados.itens
    .map((c) => {
      const pago = c.status === 'pago'
      return `<tr><td>${esc(ROTULO_TIPO_COBRANCA[c.tipo] ?? c.tipo)}</td><td>${esc(c.descricao)}</td><td style="text-align:right">${formatarReais(Number(c.valor))}</td><td style="text-align:right">${pago ? 'Pago' : 'A pagar'}</td></tr>`
    })
    .join('')

  const pixHtml = dados.pix
    ? `<h3 style="margin:16px 0 8px">Pague com Pix</h3>
<p style="margin:0 0 8px">Escaneie o QR Code com o app do seu banco:</p>
${dados.qrDataUrl ? `<p style="margin:0 0 8px"><img src="${dados.qrDataUrl}" alt="QR Code Pix" width="220" height="220"></p>` : '<p style="margin:0 0 8px">QR Code indisponível nesta prévia.</p>'}
<p style="margin:0 0 4px">Ou copie o código Pix (copia e cola):</p>
<p style="margin:0;background:#f2f2f2;padding:8px;word-break:break-all;font-family:monospace;font-size:12px">${esc(dados.pix)}</p>`
    : `<h3 style="margin:16px 0 8px">Pagamento</h3>
<p style="margin:0">O Pix desta cobrança ainda não foi gerado. Gere o boleto no painel para pagar com Pix.</p>`

  const portalHtml = dados.codigoPortal
    ? `<p style="margin:16px 0 0">Acompanhe suas cobranças no Portal do Inquilino: <a href="${PORTAL_URL}">${PORTAL_URL}</a><br>Seu código de acesso é <strong>${esc(dados.codigoPortal)}</strong>.</p>`
    : `<p style="margin:16px 0 0">Acompanhe suas cobranças no Portal do Inquilino: <a href="${PORTAL_URL}">${PORTAL_URL}</a></p>`

  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:560px">
<p>${esc(corpo).replace(/\n/g, '<br>')}</p>
<h3 style="margin:16px 0 8px">Fatura — competência ${esc(dados.competencia)} (vencimento ${formatarData(dados.vencimento)})</h3>
<table style="width:100%;border-collapse:collapse">
<thead><tr><th style="text-align:left;border-bottom:1px solid #ccc;padding:4px 0">Item</th><th style="text-align:left;border-bottom:1px solid #ccc;padding:4px 0">Descrição</th><th style="text-align:right;border-bottom:1px solid #ccc;padding:4px 0">Valor</th><th style="text-align:right;border-bottom:1px solid #ccc;padding:4px 0">Situação</th></tr></thead>
<tbody>${linhas}</tbody>
<tfoot><tr><td colspan="2" style="padding:8px 0 0"><strong>Total a pagar</strong></td><td style="text-align:right;padding:8px 0 0"><strong>${formatarReais(dados.totalAPagar)}</strong></td><td></td></tr></tfoot>
</table>
${pixHtml}
${portalHtml}
<p style="margin:16px 0 0;color:#555">${esc(cfg.assinatura)}</p>
</div>`

  return { assunto, html }
}
