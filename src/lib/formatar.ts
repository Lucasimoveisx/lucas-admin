// Formatação pt-BR usada em todas as telas: valores em R$ e datas.

/** R$ 1.820,00 — nunca "R$ 1820.00". */
export function formatarReais(valor: number): string {
  const n = Number(valor)
  if (!Number.isFinite(n)) return 'R$ 0,00'
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** "2026-12-12" -> "12/12/2026". Devolve o texto original se não for data. */
export function formatarData(valor: unknown): string {
  if (typeof valor !== 'string') return String(valor ?? '')
  const m = valor.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return valor
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** "2026-12-10T03:34:00..." -> "10/12/2026, 03:34". */
export function formatarDataHora(valor: unknown): string {
  if (typeof valor !== 'string') return String(valor ?? '')
  const dt = new Date(valor)
  if (Number.isNaN(dt.getTime())) return valor
  return dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Hoje em YYYY-MM-DD (horário local). */
export function hojeISO(): string {
  const d = new Date()
  const ano = d.getFullYear()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${ano}-${mes}-${dia}`
}

/** Soma N dias a uma data YYYY-MM-DD e devolve YYYY-MM-DD. */
export function somarDias(dataISO: string, dias: number): string {
  const d = new Date(dataISO + 'T00:00:00')
  d.setDate(d.getDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Soma N meses a uma data YYYY-MM-DD e devolve YYYY-MM-DD. */
export function somarMeses(dataISO: string, meses: number): string {
  const d = new Date(dataISO + 'T00:00:00')
  const dia = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + meses)
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(dia, ultimoDia))
  return d.toISOString().slice(0, 10)
}
