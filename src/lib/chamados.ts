// Fonte única de verdade para status, destino e atraso dos chamados.
// Dashboard, Agenda, Chamados, Demandas e busca usam estas regras para
// nunca mostrarem estados diferentes para o mesmo item.

export type RegistroChamado = Record<string, unknown>

export const STATUS_ACOMPANHAMENTO = [
  { valor: 'registrado', rotulo: 'Registrado' },
  { valor: 'direcionado', rotulo: 'Direcionado' },
  { valor: 'aguardando_agendamento', rotulo: 'Aguardando agendamento' },
  { valor: 'agendado', rotulo: 'Agendado' },
  { valor: 'em_andamento', rotulo: 'Em andamento' },
  { valor: 'em_execucao', rotulo: 'Em execução' },
  { valor: 'aguardando_peca_retorno', rotulo: 'Aguardando peça/retorno' },
  { valor: 'concluido', rotulo: 'Concluído / registro' },
  { valor: 'cancelado', rotulo: 'Cancelado' },
] as const

export const DESTINOS_ACOMPANHAMENTO = [
  { valor: 'porto', rotulo: 'Porto Seguro' },
  { valor: 'sindico', rotulo: 'Síndico / condomínio (zelador)' },
  { valor: 'proprietario', rotulo: 'Proprietário' },
  { valor: 'registro', rotulo: 'Registro na vistoria' },
  { valor: 'prestador', rotulo: 'Prestador' },
  { valor: 'outro', rotulo: 'Outro' },
] as const

export const ROTULO_STATUS: Record<string, string> = {
  aberto: 'Registrado',
  em_analise: 'Em análise',
  'em análise': 'Em análise',
  direcionado: 'Direcionado',
  aguardando_retorno: 'Em andamento',
  resolvido: 'Concluído / registro',
  fechado: 'Concluído / registro',
  ...Object.fromEntries(STATUS_ACOMPANHAMENTO.map((s) => [s.valor, s.rotulo])),
}

export const STATUS_AGUARDANDO_TERCEIRO = [
  'direcionado',
  'aguardando_agendamento',
  'agendado',
  'em_andamento',
  'em_execucao',
  'aguardando_peca_retorno',
]

export function statusAcompanhamentoDe(c: RegistroChamado): string {
  const atual = String(c.status_acompanhamento ?? '').trim()
  if (STATUS_ACOMPANHAMENTO.some((s) => s.valor === atual)) return atual
  switch (String(c.status ?? '')) {
    case 'direcionado': return 'direcionado'
    case 'aguardando_retorno': return 'em_andamento'
    case 'resolvido':
    case 'fechado': return 'concluido'
    default: return 'registrado'
  }
}

export function statusLegadoDe(statusAcompanhamento: string): string {
  switch (statusAcompanhamento) {
    case 'direcionado': return 'direcionado'
    case 'aguardando_agendamento':
    case 'agendado':
    case 'em_andamento':
    case 'em_execucao':
    case 'aguardando_peca_retorno': return 'aguardando_retorno'
    case 'concluido':
    case 'cancelado': return 'fechado'
    default: return 'aberto'
  }
}

export function rotuloStatusChamado(c: RegistroChamado): string {
  return ROTULO_STATUS[statusAcompanhamentoDe(c)] ?? statusAcompanhamentoDe(c)
}

export function rotuloDestinoChamado(valor: unknown): string {
  const destino = String(valor ?? '').trim()
  return DESTINOS_ACOMPANHAMENTO.find((d) => d.valor === destino)?.rotulo
    ?? (destino || 'Ainda vou direcionar')
}

export function chamadoAberto(c: RegistroChamado): boolean {
  return !['concluido', 'cancelado'].includes(statusAcompanhamentoDe(c))
}

export function chamadoConcluido(c: RegistroChamado): boolean {
  return ['concluido', 'cancelado'].includes(statusAcompanhamentoDe(c))
}

export function chamadoAguardandoTerceiro(c: RegistroChamado): boolean {
  return STATUS_AGUARDANDO_TERCEIRO.includes(statusAcompanhamentoDe(c))
}

/**
 * Só está atrasado o item ainda na fila da administração, com uma data
 * assumida vencida. Agendado/em andamento aguardando Porto, síndico,
 * proprietário, inquilina ou prestador nunca vira "atrasado" sozinho.
 */
export function chamadoAtrasado(c: RegistroChamado, hoje: string): boolean {
  const status = statusAcompanhamentoDe(c)
  if (chamadoConcluido(c) || STATUS_AGUARDANDO_TERCEIRO.includes(status)) return false
  return [c.data_proximo_passo, c.data_agendamento]
    .some((data) => Boolean(data) && String(data).slice(0, 10) < hoje)
}

export function grupoResponsavelChamado(c: RegistroChamado): { id: string; titulo: string; ordem: number } {
  if (chamadoConcluido(c) || String(c.destino_acompanhamento ?? '') === 'registro') {
    return { id: 'registro', titulo: 'Concluídos / registro na vistoria', ordem: 90 }
  }
  switch (String(c.destino_acompanhamento ?? '')) {
    case 'porto': return { id: 'porto', titulo: 'Porto Seguro', ordem: 10 }
    case 'sindico': return { id: 'sindico', titulo: 'Síndico / condomínio — zelador', ordem: 20 }
    case 'proprietario': return { id: 'proprietario', titulo: 'Proprietário', ordem: 30 }
    case 'prestador': return { id: 'prestador', titulo: 'Prestador', ordem: 40 }
    case 'outro': return { id: 'outro', titulo: 'Outro responsável', ordem: 50 }
    default: return { id: 'sem-destino', titulo: 'Ainda vou direcionar', ordem: 60 }
  }
}
