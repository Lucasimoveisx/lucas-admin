// Fonte única do resumo da caução. Cliente, documentos e dashboard
// devem usar esta conta: total do contrato menos parcelas depositadas.
export interface ResumoCaucao {
  total: number
  depositado: number
  falta: number
  excedente: number
  quitada: boolean
}

export function resumoCaucao(
  contrato: Record<string, unknown>,
  parcelas: Record<string, unknown>[],
): ResumoCaucao {
  const total = Math.max(0, Number(contrato.caucao_valor ?? 0) || 0)
  const depositado = parcelas
    .filter((p) => Number(p.contrato_id) === Number(contrato.id) && String(p.status) === 'depositada')
    .reduce((soma, p) => soma + Math.max(0, Number(p.valor ?? 0) || 0), 0)
  return {
    total,
    depositado,
    falta: Math.max(0, total - depositado),
    excedente: Math.max(0, depositado - total),
    quitada: total > 0 && depositado >= total,
  }
}
