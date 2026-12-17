/** Selo de estado (Ativo, Pendente, Pago, Vencido…): cor por tom, texto
 * em português. O rótulo é opcional — sem ele, o valor vira texto
 * legível ("aguardando_chaves" → "Aguardando chaves"). O tom vem do
 * valor, então o mesmo selo serve para tabelas, cartões de cobrança,
 * chamados e convites. */

const TOM_POR_VALOR: Record<string, string> = {
  ativo: 'ok',
  alugado: 'ok',
  pago: 'ok',
  recebido: 'ok',
  baixado: 'ok',
  resolvido: 'ok',
  fechado: 'ok',
  enviado: 'ok',
  rateada: 'ok',
  paga: 'ok',
  pendente: 'aviso',
  aguardando_chaves: 'aviso',
  aguardando_retorno: 'aviso',
  em_analise: 'aviso',
  aberto: 'aviso',
  manutencao: 'aviso',
  atrasado: 'perigo',
  vencido: 'perigo',
  cancelado: 'perigo',
  erro: 'perigo',
  urgente: 'perigo',
  expirado: 'perigo',
  revogado: 'perigo',
  direcionado: 'info',
  agendado: 'info',
  em_andamento: 'info',
  locacao: 'info',
  administracao: 'info',
  intermediacao: 'info',
  termo: 'info',
  vago: 'neutro',
  inativo: 'neutro',
  ignorado: 'neutro',
  usado: 'neutro',
}

function legivel(valor: string): string {
  const texto = valor.replaceAll('_', ' ').trim()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export default function StatusBadge({ valor, rotulo }: { valor: string; rotulo?: string }) {
  const tom = TOM_POR_VALOR[valor.toLowerCase()] ?? 'neutro'
  return (
    <span className={`st st-${tom}`}>
      <i className="st-ponto" aria-hidden="true" />
      {rotulo ?? legivel(valor)}
    </span>
  )
}
