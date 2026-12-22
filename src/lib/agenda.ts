// Agenda — motor de regras: gera os eventos automaticamente a partir do
// banco, sem o Lucas precisar cadastrar nada. Cada evento traz detalhes
// (valores, prazos) e a instrução passo a passo do que fazer, em linguagem
// simples, sem jargão. Nada aqui envia e-mail nem mexe no banco: é só uma
// visão do que já existe em imóveis, contratos, cobranças e chamados.
//
// O que o Lucas controla (tudo editável, nada travado):
// - tarefas manuais na tabela tarefas_agenda (criar/editar/excluir/concluir);
// - eventos automáticos: "marcar como feito", "ignorar" e "adiar" ficam
//   gravados em agenda_conclusoes (a regra continua existindo, só não
//   aparece mais como pendente);
// - categorias de eventos automáticos: ligar/desligar em agenda_config.
import { formatarData, formatarReais, somarDias, somarMeses } from './formatar'
import { ehLocacao } from './imoveis'
import { chamadoAberto, chamadoAguardandoTerceiro, rotuloDestinoChamado, rotuloStatusChamado } from './chamados'
import { estadoPagamentoSeguro } from './seguros'

export type Row = Record<string, unknown>

export type CategoriaEvento =
  | 'cobranca'
  | 'demonstrativo'
  | 'chaves'
  | 'laudo'
  | 'contrato'
  | 'chamado'
  | 'seguro'
  | 'lembrete'
  | 'tarefa'

export type PrioridadeEvento = 'baixa' | 'media' | 'alta' | 'urgente'

/** Momento do lembrete (o mesmo da rotina de e-mail): antes, no dia, depois do vencimento, ou manual. */
export type MomentoEnvio = 'antes' | 'dia' | 'depois' | 'manual'

export interface PixItem {
  descricao: string
  valor: number
  copiaCola: string
}

export interface EventoAgenda {
  id: string // chave estável: serve para "feito/ignorado/adiado"
  data: string // YYYY-MM-DD
  titulo: string
  categoria: CategoriaEvento
  prioridade: PrioridadeEvento
  imovelTitulo?: string
  inquilinoNome?: string
  detalhes: string
  passos: string[]
  origem: 'automatico' | 'manual'
  vinculo?: { tipo: 'contrato' | 'cobranca' | 'chamado' | 'imovel'; id: number }
  contratoId?: number // contrato ao qual o evento pertence (para o filtro por contrato)
  aba?: string // atalho para a tela relacionada
  // --- dados para a mensagem pronta do WhatsApp (só cobrança/lembrete) ---
  momento?: MomentoEnvio
  valorTotal?: number
  vencimento?: string // YYYY-MM-DD
  pix?: PixItem[]
  codigoPortal?: string
  inquilinoContato?: string
}

export const CATEGORIAS: { valor: CategoriaEvento; rotulo: string; descricao: string }[] = [
  { valor: 'cobranca', rotulo: 'Cobrança', descricao: 'Enviar, vencer, tolerância e atraso das cobranças.' },
  { valor: 'demonstrativo', rotulo: 'Demonstrativo', descricao: 'Pedir demonstrativos aos proprietários e enviar o demonstrativo mensal.' },
  { valor: 'chaves', rotulo: 'Chaves', descricao: 'Entrega de chaves de um contrato novo.' },
  { valor: 'laudo', rotulo: 'Laudo', descricao: 'Prazo de apontamentos pós-entrega do laudo de vistoria (5 dias corridos).' },
  { valor: 'contrato', rotulo: 'Contrato', descricao: 'Reajuste anual, aviso de 30 dias e fim da vigência.' },
  { valor: 'chamado', rotulo: 'Chamado', descricao: 'Demandas abertas de inquilinos e proprietários.' },
  { valor: 'seguro', rotulo: 'Seguro', descricao: 'Boleto do prêmio e renovação da apólice — 30 dias antes, 7 dias antes e no dia.' },
  { valor: 'lembrete', rotulo: 'Lembrete de e-mail', descricao: 'Dias em que o lembrete de pagamento é enviado (antes, no dia, depois).' },
  { valor: 'tarefa', rotulo: 'Tarefa manual', descricao: 'Tarefas que o Lucas cria na própria agenda.' },
]

export const ROTULO_CATEGORIA: Record<CategoriaEvento, string> = Object.fromEntries(
  CATEGORIAS.map((c) => [c.valor, c.rotulo]),
) as Record<CategoriaEvento, string>

export const ROTULO_PRIORIDADE: Record<PrioridadeEvento, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  urgente: 'Urgente',
}

/** "2026-12" -> "dezembro de 2026". */
export function nomeMesCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  if (!ano || !mes) return competencia
  return new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

// ---------------------------------------------------------------- datas
// Tudo em data local (YYYY-MM-DD), sem fuso horário: o dia 12 é o dia 12
// em Jundiaí, não em UTC.

function parseLocal(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00`)
}

function paraISO(d: Date): string {
  const ano = d.getFullYear()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${ano}-${mes}-${dia}`
}

function ehDiaUtil(d: Date): boolean {
  const diaSemana = d.getDay()
  return diaSemana !== 0 && diaSemana !== 6
}

/** Volta N dias úteis a partir de uma data (sem contar a data em si). */
export function subtrairDiasUteis(iso: string, dias: number): string {
  const d = parseLocal(iso)
  let faltam = dias
  while (faltam > 0) {
    d.setDate(d.getDate() - 1)
    if (ehDiaUtil(d)) faltam -= 1
  }
  return paraISO(d)
}

/** Avança N dias úteis a partir de uma data (sem contar a data em si). */
export function somarDiasUteis(iso: string, dias: number): string {
  const d = parseLocal(iso)
  let faltam = dias
  while (faltam > 0) {
    d.setDate(d.getDate() + 1)
    if (ehDiaUtil(d)) faltam -= 1
  }
  return paraISO(d)
}

/** Nome do mês de uma data YYYY-MM-DD: "dezembro de 2026". */
export function nomeMesData(iso: string): string {
  const d = parseLocal(iso)
  return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

function dentro(iso: string, inicio: string, fim: string): boolean {
  return iso >= inicio && iso <= fim
}

// ---------------------------------------------------------------- entrada

export interface DadosAgenda {
  imoveis: Row[]
  contratos: Row[]
  cobrancas: Row[]
  chamados: Row[]
  boletos: Row[]
  seguros: Row[]
  configLembretes: Row | null
}

function imovelDe(contrato: Row, imoveis: Row[]): Row | undefined {
  return imoveis.find((i) => Number(i.id) === Number(contrato.imovel_id))
}

function tituloImovel(contrato: Row, imoveis: Row[]): string {
  return String(imovelDe(contrato, imoveis)?.titulo ?? 'Imóvel')
}

// ---------------------------------------------------------------- regras

/**
 * Gera os eventos automáticos entre `inicio` e `fim` (YYYY-MM-DD).
 * Ciclo mensal usado como base (contrato e Lei do Inquilinato):
 * até o dia 1º receber demonstrativos; dias 1–2 gerar cobranças;
 * até 5 dias úteis antes do dia 12 enviar a cobrança; dia 12 vencimento;
 * dia 13 tolerância; a partir do dia 14 encargos; até o 5º dia útil
 * depois do vencimento enviar o demonstrativo ao proprietário.
 */
export function gerarEventosAutomaticos(dados: DadosAgenda, inicio: string, fim: string): EventoAgenda[] {
  const eventos: EventoAgenda[] = []
  const { imoveis, contratos, cobrancas, chamados, boletos, seguros, configLembretes } = dados
  // Só a locação gera eventos. Contrato "aguardando chaves" também entra,
  // mas só para o evento de entrega das chaves — o resto (laudo, reajuste,
  // fim e ciclo mensal) só vale depois que as chaves forem entregues.
  const contratosAtivos = contratos.filter(
    (c) => (String(c.status) === 'ativo' || String(c.status) === 'aguardando_chaves') && ehLocacao(c),
  )

  // ---------------------------------------------------------- contratos
  for (const contrato of contratosAtivos) {
    const cid = Number(contrato.id)
    const imovelRow = imovelDe(contrato, imoveis)
    const imovel = tituloImovel(contrato, imoveis)
    const mesesIptuImovel = Array.isArray(imovelRow?.iptu_meses)
      ? (imovelRow.iptu_meses as unknown[]).map(Number).filter((m) => m >= 1 && m <= 12)
      : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    const diaCondominio = Math.min(28, Math.max(1, Number(imovelRow?.condominio_dia_vencimento ?? 10)))
    const inquilino = String(contrato.inquilino_nome ?? '')
    const locador = String(contrato.locador_nome ?? '')
    const diaVenc = Number(contrato.dia_vencimento ?? 12)
    const inicioContrato = String(contrato.inicio ?? '')
    const fimContrato = String(contrato.fim ?? '')
    const base = {
      imovelTitulo: imovel,
      inquilinoNome: inquilino,
      origem: 'automatico' as const,
      vinculo: { tipo: 'contrato' as const, id: cid },
      contratoId: cid,
      aba: 'Contratos',
    }

    // Entrega de chaves.
    if (inicioContrato && dentro(inicioContrato, inicio, fim)) {
      eventos.push({
        ...base,
        id: `contrato-${cid}-chaves`,
        data: inicioContrato,
        titulo: `Entregar as chaves — ${inquilino}`,
        categoria: 'chaves',
        prioridade: 'alta',
        detalhes: `${imovel} • início do contrato em ${formatarData(inicioContrato)} • aluguel ${formatarReais(Number(contrato.aluguel ?? 0))}`,
        passos: [
          'Confira se os 3 contratos estão assinados (locação, administração e intermediação).',
          'Confira o comprovante da caução: o valor cheio tem que estar na poupança do proprietário antes de entregar as chaves.',
          'Confira se o seguro incêndio está contratado e o prêmio pago.',
          'Entregue o laudo de vistoria à inquilina e anote o prazo de apontamentos pós-entrega (5 dias corridos).',
          'Registre a leitura dos medidores (luz, água e gás) e as chaves e controles entregues.',
          'Entregue a convenção e o regimento do condomínio e explique as regras da portaria.',
        ],
      })
    }

    // O resto só vale depois das chaves: contrato "aguardando chaves"
    // não gera laudo, reajuste, fim de vigência nem ciclo mensal.
    if (String(contrato.status) !== 'ativo') continue

    // Prazo de apontamentos pós-entrega do laudo: 5 dias corridos após as chaves.
    if (inicioContrato) {
      const prazoLaudo = somarDias(inicioContrato, 5)
      if (dentro(prazoLaudo, inicio, fim)) {
        eventos.push({
          ...base,
          id: `contrato-${cid}-laudo`,
          data: prazoLaudo,
          titulo: `Fim do prazo de apontamentos do laudo — ${inquilino}`,
          categoria: 'laudo',
          prioridade: 'media',
          detalhes: `${imovel} • chaves em ${formatarData(inicioContrato)} • prazo de 5 dias corridos termina hoje`,
          passos: [
            'Veja se a inquilina apontou algum item pós-entrega (ela tem 5 dias corridos a partir das chaves).',
            'Se apontou, classifique e responda item por item: divergência do laudo vira manutenção; o que já constava no laudo é só registro.',
            'Se não apontou nada, o laudo vale como está — guarde a confirmação.',
          ],
        })
      }
    }

    // Reajuste anual pelo índice do contrato (todo aniversário do início).
    if (inicioContrato && fimContrato) {
      for (let anos = 1; anos <= 10; anos += 1) {
        const dataReajuste = somarMeses(inicioContrato, anos * 12)
        if (dataReajuste > fimContrato) break
        if (dentro(dataReajuste, inicio, fim)) {
          eventos.push({
            ...base,
            id: `contrato-${cid}-reajuste-${dataReajuste.slice(0, 7)}`,
            data: dataReajuste,
            titulo: `Reajustar o aluguel — ${inquilino}`,
            categoria: 'contrato',
            prioridade: 'media',
            detalhes: `${imovel} • índice do contrato: ${String(contrato.indice ?? 'ipca').toUpperCase()} • aluguel atual ${formatarReais(Number(contrato.aluguel ?? 0))}`,
            passos: [
              'Confira o índice acumulado dos últimos 12 meses.',
              'Calcule o novo aluguel e avise a inquilina com antecedência.',
              'Aplique o reajuste na aba Contratos e gere as próximas cobranças com o valor novo.',
            ],
          })
        }
      }
    }

    // Aviso de 30 dias antes do fim + fim da vigência.
    if (fimContrato) {
      const aviso30 = somarDias(fimContrato, -30)
      if (dentro(aviso30, inicio, fim)) {
        eventos.push({
          ...base,
          id: `contrato-${cid}-fim30`,
          data: aviso30,
          titulo: `Contrato termina em 30 dias — ${inquilino}`,
          categoria: 'contrato',
          prioridade: 'media',
          detalhes: `${imovel} • fim em ${formatarData(fimContrato)}`,
          passos: [
            'Converse com o proprietário e a inquilina: renovar, encerrar ou vender?',
            'Se renovar, combine o novo valor e o novo prazo antes do fim.',
            'Se encerrar, combine a data de saída e agende a vistoria de saída.',
          ],
        })
      }
      if (dentro(fimContrato, inicio, fim)) {
        eventos.push({
          ...base,
          id: `contrato-${cid}-fim`,
          data: fimContrato,
          titulo: `Fim da vigência do contrato — ${inquilino}`,
          categoria: 'contrato',
          prioridade: 'alta',
          detalhes: `${imovel} • ${inquilino}`,
          passos: [
            'Confira se houve renovação ou encerramento.',
            'Se encerrou: faça a vistoria de saída e compare com o laudo de entrada.',
            'Se renovou: cadastre o novo prazo e o novo valor na aba Contratos.',
          ],
        })
      }
    }

    // ------------------------------------------- ciclo mensal do contrato
    // Meses entre o início do contrato e o fim (ou até o fim da janela).
    if (inicioContrato && fimContrato) {
      const mesInicio = inicioContrato.slice(0, 7)
      const mesFim = fimContrato.slice(0, 7)
      const mesJanelaFim = fim.slice(0, 7)
      const ultimoMes = mesFim < mesJanelaFim ? mesFim : mesJanelaFim
      let mes = mesInicio
      while (mes <= ultimoMes) {
        const [ano, m] = mes.split('-').map(Number)
        const dia1 = `${mes}-01`
        const vencimento = `${mes}-${String(Math.min(diaVenc, 28)).padStart(2, '0')}`
        const mesNome = nomeMesCompetencia(mes)
        const ehPrimeiroMes = mes === mesInicio
        // Primeiro mês parcial (contrato começou depois do dia 1º): o
        // período dele já está dentro da cobrança do mês seguinte — não
        // gerar competência desse mês nem demonstrativo dele. Ex.: Ap 307
        // começa 12/12/2026 e a 1ª cobrança é 12/01/2027.
        const primeiroMesParcial = ehPrimeiroMes && inicioContrato > dia1
        // IPTU nos meses configurados no imóvel. Sem configuração antiga,
        // mantém fev–nov; no Ap 307 esse é o calendário correto.
        const temIptu = mesesIptuImovel.includes(m) && Number(imovelRow?.iptu_mensal ?? 0) > 0
        const partes = ehPrimeiroMes
          ? 'aluguel (período completo)'
          : `aluguel + condomínio${temIptu ? ' + IPTU' : ' (sem IPTU neste mês)'}`

        // Dia 1º: pedir demonstrativos aos proprietários.
        if (!primeiroMesParcial && dentro(dia1, inicio, fim)) {
          eventos.push({
            ...base,
            id: `ciclo-${cid}-${mes}-demonstrativos`,
            data: dia1,
            titulo: `Pedir demonstrativos de condomínio e IPTU — ${locador}`,
            categoria: 'demonstrativo',
            prioridade: 'media',
            detalhes: `${imovel} • competência ${mesNome} • o proprietário manda os valores até hoje`,
            passos: [
              `Peça a ${locador} os demonstrativos de condomínio e IPTU de ${mesNome}.`,
              'Confira os valores reais: eles valem mais do que a estimativa cadastrada.',
              'Se o condomínio vier diferente, atualize o valor no imóvel antes de gerar as cobranças.',
              'Sem o demonstrativo em mãos, o item passa para o próximo vencimento sem mora (Cláusula 4ª da locação).',
            ],
          })
        }

        // Dias 1–2: gerar as cobranças do mês.
        if (!primeiroMesParcial && dentro(dia1, inicio, fim)) {
          eventos.push({
            ...base,
            id: `ciclo-${cid}-${mes}-gerar`,
            data: dia1,
            titulo: `Gerar as cobranças de ${mesNome} — ${inquilino}`,
            categoria: 'cobranca',
            prioridade: 'alta',
            detalhes: `${imovel} • ${partes} • vencimento dia ${diaVenc}`,
            passos: [
              'Abra a aba Financeiro e gere as cobranças da competência.',
              `Confira o que entra neste mês: ${partes}.`,
              `Confira o vencimento (dia ${diaVenc}) e o valor de cada item antes de salvar.`,
              'Depois de gerar, crie o Pix na aba Pix direto.',
            ],
            aba: 'Financeiro',
          })
        }

        // Vencimento do condomínio perante o condomínio (proprietário).
        // A inquilina reembolsa a parte ordinária junto do aluguel.
        const vencimentoCondominio = `${mes}-${String(diaCondominio).padStart(2, '0')}`
        const defasagemCondominio = Math.min(3, Math.max(0, Number(contrato.condominio_defasagem_meses ?? 0)))
        const competenciaCondominio = somarMeses(`${mes}-01`, -defasagemCondominio).slice(0, 7)
        const competenciaDentroDoContrato = !inicioContrato || competenciaCondominio >= inicioContrato.slice(0, 7)
        if (competenciaDentroDoContrato && Number(imovelRow?.condominio ?? 0) > 0 && dentro(vencimentoCondominio, inicio, fim)) {
          eventos.push({
            ...base,
            id: `ciclo-${cid}-${mes}-condominio`,
            data: vencimentoCondominio,
            titulo: `Conferir boleto do condomínio — ${imovel}`,
            categoria: 'demonstrativo',
            prioridade: 'media',
            detalhes: `${imovel} • competência ${nomeMesCompetencia(competenciaCondominio)} • condomínio vence dia ${diaCondominio} • responsável perante o condomínio: proprietário • reembolso da inquilina junto do aluguel dia ${diaVenc}`,
            passos: [
              'Confira se o boleto do condomínio foi pago pelo proprietário.',
              'Guarde o demonstrativo para compor a cobrança/reembolso da inquilina.',
              'Não transfira o condomínio para o nome da inquilina.',
            ],
            aba: 'Financeiro',
          })
        }

        // 5º dia útil após o vencimento: demonstrativo ao proprietário.
        const dataDemonstrativo = somarDiasUteis(vencimento, 5)
        if (!primeiroMesParcial && dentro(dataDemonstrativo, inicio, fim)) {
          eventos.push({
            ...base,
            id: `ciclo-${cid}-${mes}-demonstrativo`,
            data: dataDemonstrativo,
            titulo: `Enviar demonstrativo mensal a ${locador}`,
            categoria: 'demonstrativo',
            prioridade: 'media',
            detalhes: `${imovel} • competência ${mesNome} • vencimento ${formatarData(vencimento)}`,
            passos: [
              'Confira o que a inquilina pagou e o que ainda está pendente.',
              'Gere o demonstrativo na aba Financeiro (bruto, taxa e líquido).',
              'Envie ao proprietário e, se a taxa já foi recebida, marque "Taxa recebida".',
            ],
            aba: 'Financeiro',
          })
        }

        mes = somarMeses(`${mes}-01`, 1).slice(0, 7)
        if (ano > 2100) break
      }
    }
  }

  // ---------------------------------------------------------- cobranças
  // Agrupa as cobranças pendentes por contrato + vencimento: o Ap 307
  // tem aluguel + condomínio (+ IPTU) na mesma data — um único cartão
  // por dia, com os itens e o total, em vez de repetir o mesmo aviso
  // para cada item.
  const gruposCobranca = new Map<string, { contrato: Row; venc: string; itens: Row[] }>()
  for (const cobranca of cobrancas) {
    if (String(cobranca.status) !== 'pendente') continue
    const contrato = contratos.find((c) => Number(c.id) === Number(cobranca.contrato_id))
    if (!contrato || !ehLocacao(contrato)) continue
    const venc = String(cobranca.vencimento ?? '').slice(0, 10)
    if (!venc) continue
    const chave = `${Number(contrato.id)}|${venc}`
    const grupo = gruposCobranca.get(chave) ?? { contrato, venc, itens: [] }
    grupo.itens.push(cobranca)
    gruposCobranca.set(chave, grupo)
  }
  for (const grupo of gruposCobranca.values()) {
    const { contrato, venc, itens } = grupo
    const imovel = tituloImovel(contrato, imoveis)
    const inquilino = String(contrato.inquilino_nome ?? '')
    const cid = Number(contrato.id)
    const total = itens.reduce((s, i) => s + Number(i.valor ?? 0), 0)
    const itensTexto = itens.map((i) => `${String(i.descricao ?? 'Cobrança')} ${formatarReais(Number(i.valor ?? 0))}`).join(' + ')
    const competencia = nomeMesCompetencia(String(itens[0]?.competencia ?? ''))
    // Pix já gerado para os itens do grupo (um por cobrança, se houver).
    const pix: PixItem[] = itens
      .map((i) => {
        const boleto = boletos.find((b) => Number(b.cobranca_id) === Number(i.id) && String(b.pix_copia_cola ?? '').trim())
        if (!boleto) return null
        return { descricao: String(i.descricao ?? 'Cobrança'), valor: Number(i.valor ?? 0), copiaCola: String(boleto.pix_copia_cola) }
      })
      .filter((p): p is PixItem => p !== null)
    const base = {
      imovelTitulo: imovel,
      inquilinoNome: inquilino,
      origem: 'automatico' as const,
      vinculo: { tipo: 'cobranca' as const, id: Number(itens[0]?.id) },
      contratoId: cid,
      aba: 'Financeiro',
      // Dados para a mensagem pronta do WhatsApp.
      valorTotal: total,
      vencimento: venc,
      pix,
      codigoPortal: String(contrato.codigo_portal ?? '') || undefined,
      inquilinoContato: String(contrato.inquilino_contato ?? '') || undefined,
    }
    const descricao = `${itensTexto} = ${formatarReais(total)} • competência ${competencia}`

    // Enviar a cobrança: até 5 dias úteis antes do vencimento.
    const dataEnvio = subtrairDiasUteis(venc, 5)
    if (dentro(dataEnvio, inicio, fim)) {
      eventos.push({
        ...base,
        id: `cob-${cid}-${venc}-enviar`,
        data: dataEnvio,
        titulo: `Enviar cobrança a ${inquilino}`,
        categoria: 'cobranca',
        prioridade: 'alta',
        momento: 'antes',
        detalhes: `${imovel} • ${descricao} • vence ${formatarData(venc)}`,
        passos: [
          'Gere o Pix da cobrança na aba Pix direto (copia e cola + QR Code).',
          'Envie a cobrança à inquilina (e-mail ou WhatsApp) ou deixe disponível no Portal do Inquilino.',
          'Confira se ela recebeu com pelo menos 5 dias úteis de antecedência do vencimento.',
        ],
      })
    }

    // Dia do vencimento.
    if (dentro(venc, inicio, fim)) {
      eventos.push({
        ...base,
        id: `cob-${cid}-${venc}-vencimento`,
        data: venc,
        titulo: `Vencimento da cobrança — ${inquilino}`,
        categoria: 'cobranca',
        prioridade: 'alta',
        momento: 'dia',
        detalhes: `${imovel} • ${descricao}`,
        passos: [
          'Confira se o pagamento caiu na conta do proprietário.',
          'Se caiu, dê baixa na cobrança na aba Financeiro e avise o proprietário em até 24h.',
          'Se não caiu, aguarde: a inquilina ainda tem 1 dia de tolerância sem acréscimo.',
        ],
      })
    }

    // Tolerância: 1 dia após o vencimento.
    const dataTolerancia = somarDias(venc, 1)
    if (dentro(dataTolerancia, inicio, fim)) {
      eventos.push({
        ...base,
        id: `cob-${cid}-${venc}-tolerancia`,
        data: dataTolerancia,
        titulo: `Último dia sem encargos — ${inquilino}`,
        categoria: 'cobranca',
        prioridade: 'media',
        momento: 'depois',
        detalhes: `${imovel} • ${descricao} • venceu ${formatarData(venc)}`,
        passos: [
          'Hoje ainda não há multa nem juros: é o dia de tolerância do contrato.',
          'Se o pagamento cair hoje, dê baixa normalmente, sem encargos.',
          'A partir de amanhã entram multa de 10%, juros de 1% ao mês e IPCA.',
        ],
      })
    }

    // Atraso: a partir do 2º dia após o vencimento (dia 14, quando vence dia 12).
    const dataAtraso = somarDias(venc, 2)
    if (dentro(dataAtraso, inicio, fim)) {
      eventos.push({
        ...base,
        id: `cob-${cid}-${venc}-atraso`,
        data: dataAtraso,
        titulo: `Cobrança em atraso — aplicar encargos (${inquilino})`,
        categoria: 'cobranca',
        prioridade: 'urgente',
        momento: 'manual',
        detalhes: `${imovel} • ${descricao} • venceu ${formatarData(venc)}`,
        passos: [
          'Avise a inquilina do atraso e do novo valor com os encargos.',
          'Lance os encargos na aba Financeiro: multa de 10%, juros de 1% ao mês (pro-rata) e IPCA.',
          'Quando pagar, dê baixa na cobrança e nos encargos e avise o proprietário.',
        ],
      })
    }
  }

  // ---------------------------------------------------------- chamados
  // A agenda só recebe compromisso com data. Item aguardando terceiro
  // sem data continua no quadro de Chamados, sem virar tarefa de hoje
  // nem "atrasado". Se a data combinada passar e ele continuar aberto,
  // ele reaparece hoje para conferência — ainda sem rótulo de atrasado.
  const hojeAgenda = paraISO(new Date())
  for (const chamado of chamados) {
    if (!chamadoAberto(chamado)) continue
    const aguardandoTerceiro = chamadoAguardandoTerceiro(chamado)
    const contrato = contratos.find((c) => Number(c.id) === Number(chamado.contrato_id))
    const imovel = contrato ? tituloImovel(contrato, imoveis) : ''
    const inquilino = contrato ? String(contrato.inquilino_nome ?? '') : ''
    const responsavel = String(chamado.responsavel_lei ?? '')
    const responsavelTexto = responsavel === 'locador'
      ? 'Responsabilidade do proprietário.'
      : responsavel === 'locatario'
        ? 'Responsabilidade da inquilina.'
        : 'Responsabilidade ainda a classificar.'
    const prioridade = (['baixa', 'media', 'alta', 'urgente'].includes(String(chamado.prioridade))
      ? String(chamado.prioridade)
      : 'media') as PrioridadeEvento
    const dataCompromisso = String(chamado.data_agendamento ?? chamado.data_proximo_passo ?? '').slice(0, 10)
    if (!dataCompromisso) continue
    const dataEvento = aguardandoTerceiro && dataCompromisso < hojeAgenda ? hojeAgenda : dataCompromisso
    if (!dentro(dataEvento, inicio, fim)) continue
    const destino = rotuloDestinoChamado(chamado.destino_acompanhamento)
    const proximoPasso = String(chamado.proximo_passo ?? '').trim()
    eventos.push({
      id: `chamado-${Number(chamado.id)}`,
      data: dataEvento,
      titulo: `${rotuloStatusChamado(chamado)} — ${String(chamado.titulo ?? '')}`,
      categoria: 'chamado',
      prioridade,
      imovelTitulo: imovel || undefined,
      inquilinoNome: inquilino || undefined,
      detalhes: [
        responsavelTexto,
        `Com: ${destino}`,
        `Status: ${rotuloStatusChamado(chamado)}`,
        chamado.data_agendamento ? `Agendamento: ${formatarData(String(chamado.data_agendamento).slice(0, 10))}${chamado.data_agendamento_fim ? ` até ${formatarData(String(chamado.data_agendamento_fim).slice(0, 10))}` : ''}` : '',
        chamado.prestador_nome || chamado.prestador_identificacao ? `Prestador: ${[chamado.prestador_nome, chamado.prestador_identificacao].filter(Boolean).join(' • ')}` : '',
        chamado.protocolo_externo ? `Protocolo: ${String(chamado.protocolo_externo)}` : '',
        proximoPasso ? `Próximo passo: ${proximoPasso}` : '',
        chamado.observacao_acompanhamento ? String(chamado.observacao_acompanhamento) : '',
      ].filter(Boolean).join(' • '),
      passos: aguardandoTerceiro
        ? [
            'Confira o retorno de quem ficou responsável.',
            'A administração só registra e direciona; não executa nem acompanha o prestador no local.',
            'Atualize status, data ou próximo passo na aba Chamados quando houver retorno.',
          ]
        : [
            'Classifique e direcione ao responsável.',
            'A administração só recebe, classifica e direciona; não executa o serviço.',
            'Registre o próximo passo na aba Chamados.',
          ],
      origem: 'automatico',
      vinculo: { tipo: 'chamado', id: Number(chamado.id) },
      contratoId: contrato ? Number(contrato.id) : undefined,
      aba: 'Chamados',
    })
  }

  // ---------------------------------------------------------- seguros
  // Renovação da apólice: 30 dias antes (preparar), 7 dias antes
  // (urgência) e no dia (renovar ou trocar de seguradora).
  for (const seguro of seguros) {
    const renovacao = String(seguro.data_renovacao ?? '').slice(0, 10)
    const contrato = contratos.find((c) => Number(c.id) === Number(seguro.contrato_id))
    const imovel = seguro.imovel_id
      ? imoveis.find((i) => Number(i.id) === Number(seguro.imovel_id))
      : contrato
        ? imoveis.find((i) => Number(i.id) === Number(contrato.imovel_id))
        : undefined
    const imovelTitulo = imovel ? String(imovel.titulo ?? '') : 'Imóvel'
    const base = {
      imovelTitulo,
      inquilinoNome: contrato ? String(contrato.inquilino_nome ?? '') : undefined,
      origem: 'automatico' as const,
      vinculo: {
        tipo: (seguro.imovel_id ? 'imovel' : 'contrato') as 'imovel' | 'contrato',
        id: Number(seguro.imovel_id ?? seguro.contrato_id ?? 0),
      },
      contratoId: contrato ? Number(contrato.id) : undefined,
      aba: 'Seguros',
    }
    const pagamento = estadoPagamentoSeguro(seguro)
    const detalhes = `${imovelTitulo} • ${String(seguro.seguradora)} — apólice ${String(seguro.numero_apolice)} • prêmio ${formatarReais(Number(seguro.premio ?? 0))} • ${pagamento.rotulo}${pagamento.vencimento ? ` • vencimento ${formatarData(pagamento.vencimento)}` : ''}`
    if (pagamento.status !== 'pago' && pagamento.vencimento && dentro(pagamento.vencimento, inicio, fim)) {
      eventos.push({
        ...base,
        id: `seguro-${Number(seguro.id)}-boleto-${pagamento.vencimento}`,
        data: pagamento.vencimento,
        titulo: `${pagamento.rotulo} do seguro — ${imovelTitulo}`,
        categoria: 'seguro',
        prioridade: pagamento.vencimento <= paraISO(new Date()) ? 'urgente' : 'alta',
        detalhes,
        passos: [
          'Confira o boleto atualizado da seguradora/corretora antes de pagar.',
          'Só marque como pago no sistema depois de ter o comprovante.',
          'Guarde o comprovante e atualize o status na aba Seguros.',
        ],
      })
    }
    if (!renovacao) continue
    const avisos: { dias: number; prioridade: PrioridadeEvento; titulo: string; passos: string[] }[] = [
      {
        dias: -30,
        prioridade: 'media',
        titulo: `Renovação do seguro em 30 dias — ${imovelTitulo}`,
        passos: [
          `Avise o proprietário que a apólice ${String(seguro.numero_apolice)} (${String(seguro.seguradora)}) vence em ${formatarData(renovacao)}.`,
          'Peça cotações de renovação (mesma seguradora e, se valer a pena, outras).',
          'Confira se a cobertura continua a mesma (incêndio, raio e explosão) e se o valor do prêmio mudou.',
        ],
      },
      {
        dias: -7,
        prioridade: 'alta',
        titulo: `Renovação do seguro em 7 dias — ${imovelTitulo}`,
        passos: [
          `Falta 1 semana para vencer a apólice ${String(seguro.numero_apolice)} (${String(seguro.seguradora)}).`,
          'Confirme com o proprietário qual proposta foi aceita e se o pagamento já foi feito.',
          'Sem renovação, o imóvel fica sem cobertura — não deixe passar do vencimento.',
        ],
      },
      {
        dias: 0,
        prioridade: 'urgente',
        titulo: `Renovar o seguro hoje — ${imovelTitulo}`,
        passos: [
          `A apólice ${String(seguro.numero_apolice)} (${String(seguro.seguradora)}) vence hoje.`,
          'Confira se a renovação foi paga e se a nova apólice chegou.',
          'Guarde a apólice nova na aba Seguros (editar a apólice e anexar o PDF) para o próximo lembrete já nascer certo.',
        ],
      },
    ]
    for (const aviso of avisos) {
      const data = somarDias(renovacao, aviso.dias)
      if (!dentro(data, inicio, fim)) continue
      eventos.push({
        ...base,
        id: `seguro-${Number(seguro.id)}-renovacao${aviso.dias === 0 ? '' : `${aviso.dias}d`}`,
        data,
        titulo: aviso.titulo,
        categoria: 'seguro',
        prioridade: aviso.prioridade,
        detalhes,
        passos: aviso.passos,
      })
    }
  }

  // ---------------------------------------------------------- lembretes
  // Um lembrete por contrato + vencimento + momento (não um por item da
  // cobrança): o e-mail leva o total do dia.
  if (configLembretes) {
    const geralAtivo = Boolean(configLembretes.geral_ativo)
    const diasAntes = Number(configLembretes.dias_antes ?? 5)
    const noDia = Boolean(configLembretes.enviar_no_dia ?? true)
    const diasDepois = Number(configLembretes.dias_depois ?? 1)
    for (const grupo of gruposCobranca.values()) {
      const { contrato, venc, itens } = grupo
      if (!contrato.lembretes_ativos || !contrato.inquilino_email) continue
      const imovel = tituloImovel(contrato, imoveis)
      const inquilino = String(contrato.inquilino_nome ?? '')
      const cid = Number(contrato.id)
      const total = itens.reduce((s, i) => s + Number(i.valor ?? 0), 0)
      const pix: PixItem[] = itens
        .map((i) => {
          const boleto = boletos.find((b) => Number(b.cobranca_id) === Number(i.id) && String(b.pix_copia_cola ?? '').trim())
          if (!boleto) return null
          return { descricao: String(i.descricao ?? 'Cobrança'), valor: Number(i.valor ?? 0), copiaCola: String(boleto.pix_copia_cola) }
        })
        .filter((p): p is PixItem => p !== null)
      const momentos: { momento: string; data: string }[] = [
        { momento: 'antes', data: somarDias(venc, -diasAntes) },
        ...(noDia ? [{ momento: 'dia', data: venc }] : []),
        { momento: 'depois', data: somarDias(venc, diasDepois) },
      ]
      for (const { momento, data } of momentos) {
        if (!dentro(data, inicio, fim)) continue
        eventos.push({
          id: `lembrete-${cid}-${venc}-${momento}`,
          data,
          titulo: `Lembrete de pagamento por e-mail — ${inquilino}`,
          categoria: 'lembrete',
          prioridade: geralAtivo ? 'media' : 'baixa',
          imovelTitulo: imovel,
          inquilinoNome: inquilino,
          detalhes: `${imovel} • ${formatarReais(total)} • vence ${formatarData(venc)} • envio automático: ${geralAtivo ? 'LIGADO' : 'DESLIGADO'}`,
          passos: geralAtivo
            ? [
                'O e-mail sai sozinho neste dia, conforme os ajustes da aba Lembretes.',
                'Confira no histórico de envios se o e-mail foi entregue.',
                'Se a inquilina não recebeu, confira o e-mail cadastrado no contrato.',
              ]
            : [
                'O envio automático está DESLIGADO — nenhum e-mail sai sozinho.',
                'Para enviar, ligue o envio geral na aba Lembretes ou envie a cobrança manualmente.',
                'O lembrete só vai para contratos com e-mail da inquilina e lembretes ligados.',
              ],
          origem: 'automatico',
          vinculo: { tipo: 'cobranca', id: Number(itens[0]?.id) },
          contratoId: Number(contrato.id),
          aba: 'Lembretes',
          // Dados para a mensagem pronta do WhatsApp.
          momento: momento as MomentoEnvio,
          valorTotal: total,
          vencimento: venc,
          pix,
          codigoPortal: String(contrato.codigo_portal ?? '') || undefined,
          inquilinoContato: String(contrato.inquilino_contato ?? '') || undefined,
        })
      }
    }
  }

  eventos.sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo))
  return eventos
}

// ---------------------------------------------------------------- tarefas

/** Converte uma tarefa manual (tabela tarefas_agenda) em evento da agenda. */
export function tarefaParaEvento(tarefa: Row, imoveis: Row[], contratos: Row[]): EventoAgenda {
  const contrato = contratos.find((c) => Number(c.id) === Number(tarefa.contrato_id))
  const imovel = tarefa.imovel_id
    ? imoveis.find((i) => Number(i.id) === Number(tarefa.imovel_id))
    : contrato
      ? imovelDe(contrato, imoveis)
      : undefined
  const categoria = (['cobranca', 'demonstrativo', 'chaves', 'laudo', 'contrato', 'chamado', 'lembrete', 'tarefa'].includes(String(tarefa.categoria))
    ? String(tarefa.categoria)
    : 'tarefa') as CategoriaEvento
  return {
    id: `manual-${Number(tarefa.id)}`,
    data: String(tarefa.data ?? '').slice(0, 10),
    titulo: String(tarefa.titulo ?? ''),
    categoria,
    prioridade: 'media',
    imovelTitulo: imovel ? String(imovel.titulo ?? '') : undefined,
    inquilinoNome: contrato ? String(contrato.inquilino_nome ?? '') : undefined,
    detalhes: String(tarefa.descricao ?? ''),
    passos: String(tarefa.descricao ?? '')
      .split('\n')
      .map((p) => p.trim())
      .filter(Boolean),
    origem: 'manual',
    vinculo: tarefa.contrato_id ? { tipo: 'contrato', id: Number(tarefa.contrato_id) } : undefined,
    contratoId: tarefa.contrato_id ? Number(tarefa.contrato_id) : undefined,
  }
}

// ------------------------------------------------- estado (feito/ignorado)

/**
 * Aplica o estado salvo em agenda_conclusoes aos eventos automáticos:
 * "feito" e "ignorado" somem das listas de pendentes; "adiado" move o
 * evento para a nova data. Eventos manuais concluídos somem também.
 */
export function aplicarEstado(
  eventos: EventoAgenda[],
  conclusoes: Row[],
  tarefasConcluidas: Set<number>,
): EventoAgenda[] {
  const porChave = new Map<string, Row>()
  for (const c of conclusoes) porChave.set(String(c.chave), c)
  const saida: EventoAgenda[] = []
  for (const ev of eventos) {
    if (ev.origem === 'manual') {
      const idNum = Number(ev.id.replace('manual-', ''))
      if (tarefasConcluidas.has(idNum)) continue
      saida.push(ev)
      continue
    }
    // Chamado é a fonte única: estado antigo da Agenda (adiado/feito/
    // ignorado) nunca sobrescreve data/status atuais do chamado.
    if (ev.categoria === 'chamado') { saida.push(ev); continue }
    const estado = porChave.get(ev.id)
    if (!estado) {
      saida.push(ev)
      continue
    }
    if (estado.estado === 'feito' || estado.estado === 'ignorado') continue
    if (estado.estado === 'adiado' && estado.adiado_para) {
      saida.push({ ...ev, data: String(estado.adiado_para).slice(0, 10) })
      continue
    }
    saida.push(ev)
  }
  return saida
}

/** Remove as categorias que o Lucas desligou em agenda_config. */
export function filtrarCategorias(eventos: EventoAgenda[], desligadas: string[]): EventoAgenda[] {
  if (!desligadas.length) return eventos
  const set = new Set(desligadas)
  return eventos.filter((ev) => !(ev.origem === 'automatico' && set.has(ev.categoria)))
}
