// Competência do condomínio pode ser anterior ao mês do vencimento.
// Ex.: defasagem 1 e vencimento em janeiro => competência de dezembro.
export type MetodoCondominio =
  | 'ciclo_proporcional'
  | 'defasado_sem_estimativa'
  | 'defasado_com_ajuste'

export const ROTULO_METODO_CONDOMINIO: Record<MetodoCondominio, string> = {
  ciclo_proporcional: 'Proporcional ao ciclo, pela competência',
  defasado_sem_estimativa: 'Competência defasada, só valor real (sem estimativa)',
  defasado_com_ajuste: 'Competência defasada, com ajuste no mês seguinte',
}

export function competenciaDoVencimento(vencimento: string, defasagemMeses = 0): string {
  const [ano, mes] = vencimento.slice(0, 7).split('-').map(Number)
  if (!ano || !mes) return ''
  const data = new Date(Date.UTC(ano, mes - 1 - Math.max(0, defasagemMeses), 1))
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`
}

export function metodoCondominioDe(contrato: Record<string, unknown>): MetodoCondominio {
  const metodo = String(contrato.condominio_metodo ?? '')
  return metodo in ROTULO_METODO_CONDOMINIO
    ? metodo as MetodoCondominio
    : 'ciclo_proporcional'
}
