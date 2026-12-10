// Calculadora de cobrança proporcional de contas de consumo.
// Três métodos, sempre com a conta explicada e registrada.

export type MetodoRateio = 'prorata_dias' | 'leitura' | 'rateio'

export interface ResultadoProporcional {
  valor: number
  explicacao: string
  metodo: MetodoRateio
}

/** Pró-rata por dias de ocupação: valor total x dias ocupados / dias do período. */
export function prorataDias(valorTotal: number, diasOcupados: number, diasPeriodo: number): ResultadoProporcional {
  if (diasPeriodo <= 0) throw new Error('Dias do período precisam ser maiores que zero.')
  if (diasOcupados < 0 || diasOcupados > diasPeriodo) throw new Error('Dias ocupados fora do período.')
  const valor = (valorTotal * diasOcupados) / diasPeriodo
  return {
    valor: Number(valor.toFixed(2)),
    metodo: 'prorata_dias',
    explicacao: `R$ ${valorTotal.toFixed(2)} × ${diasOcupados} dias ocupados / ${diasPeriodo} dias do período = R$ ${valor.toFixed(2)}`,
  }
}

/** Por leitura do medidor: consumo (atual - anterior) x tarifa. */
export function porLeitura(leituraAnterior: number, leituraAtual: number, tarifa: number): ResultadoProporcional {
  const consumo = leituraAtual - leituraAnterior
  if (consumo < 0) throw new Error('Leitura atual menor que a anterior.')
  const valor = consumo * tarifa
  return {
    valor: Number(valor.toFixed(2)),
    metodo: 'leitura',
    explicacao: `Consumo ${consumo} (${leituraAtual} − ${leituraAnterior}) × tarifa R$ ${tarifa.toFixed(4)} = R$ ${valor.toFixed(2)}`,
  }
}

/** Por rateio: valor total x percentual, ou dividido em partes iguais. */
export function porRateio(valorTotal: number, opts: { percentual?: number; partes?: number }): ResultadoProporcional {
  if (opts.percentual !== undefined) {
    if (opts.percentual < 0 || opts.percentual > 100) throw new Error('Percentual precisa estar entre 0 e 100.')
    const valor = (valorTotal * opts.percentual) / 100
    return {
      valor: Number(valor.toFixed(2)),
      metodo: 'rateio',
      explicacao: `R$ ${valorTotal.toFixed(2)} × ${opts.percentual}% = R$ ${valor.toFixed(2)}`,
    }
  }
  const partes = opts.partes ?? 1
  if (partes <= 0) throw new Error('Número de partes precisa ser maior que zero.')
  const valor = valorTotal / partes
  return {
    valor: Number(valor.toFixed(2)),
    metodo: 'rateio',
    explicacao: `R$ ${valorTotal.toFixed(2)} / ${partes} partes = R$ ${valor.toFixed(2)}`,
  }
}

/** Geração mensal respeitando vigência, com pró-rata no 1º e no último mês. */
export function valorMensalComProrata(
  aluguel: number,
  inicio: string,
  fim: string,
  competencia: string, // YYYY-MM
): { valor: number; prorata: boolean; explicacao: string } {
  const [ano, mes] = competencia.split('-').map(Number)
  const diasNoMes = new Date(ano, mes, 0).getDate()
  const ini = new Date(inicio + 'T00:00:00')
  const fimD = new Date(fim + 'T00:00:00')
  const mesIni = new Date(ano, mes - 1, 1)
  const mesFim = new Date(ano, mes, 0)
  if (fimD < mesIni || ini > mesFim) {
    return { valor: 0, prorata: false, explicacao: 'Fora da vigência do contrato — nada a gerar.' }
  }
  const primeiroDia = ini > mesIni ? ini.getDate() : 1
  const ultimoDia = fimD < mesFim ? fimD.getDate() : diasNoMes
  const dias = ultimoDia - primeiroDia + 1
  if (dias >= diasNoMes) {
    return { valor: aluguel, prorata: false, explicacao: 'Mês cheio.' }
  }
  const valor = Number(((aluguel * dias) / diasNoMes).toFixed(2))
  return {
    valor,
    prorata: true,
    explicacao: `Pró-rata: R$ ${aluguel.toFixed(2)} × ${dias} dias / ${diasNoMes} dias = R$ ${valor.toFixed(2)}`,
  }
}

/** Taxa de administração: 10% só a partir do Nº aluguel recebido (padrão: 2º). */
export function taxaAdministracao(
  aluguelRecebido: number,
  alugueisRecebidos: number,
  taxaAPartirDoAluguel = 2,
  pct = 10,
): { taxa: number; explicacao: string } {
  if (alugueisRecebidos < taxaAPartirDoAluguel) {
    return { taxa: 0, explicacao: `Taxa zero: só a partir do ${taxaAPartirDoAluguel}º aluguel recebido.` }
  }
  const taxa = Number(((aluguelRecebido * pct) / 100).toFixed(2))
  return { taxa, explicacao: `Taxa ${pct}% sobre R$ ${aluguelRecebido.toFixed(2)} = R$ ${taxa.toFixed(2)}` }
}

/**
 * Encargos de atraso do aluguel (contrato padrão: multa de 10%, juros de
 * 1% ao mês pro-rata e correção pelo IPCA). Tolerância de 1 dia após o
 * vencimento: só há encargo a partir do 2º dia de atraso.
 */
export function encargosAtraso(
  valor: number,
  vencimento: string, // YYYY-MM-DD
  hojeISO: string, // YYYY-MM-DD
  ipcaPct = 0,
): {
  diasAtraso: number
  multa: number
  juros: number
  correcao: number
  total: number
  dentroDoPrazo: boolean
  explicacao: string
} {
  const diaMs = 24 * 60 * 60 * 1000
  const v = new Date(vencimento + 'T00:00:00').getTime()
  const h = new Date(hojeISO + 'T00:00:00').getTime()
  const diasCorridos = Math.floor((h - v) / diaMs)
  const diasAtraso = diasCorridos - 1 // tolerância de 1 dia
  if (diasAtraso <= 0) {
    return {
      diasAtraso: 0, multa: 0, juros: 0, correcao: 0, total: 0,
      dentroDoPrazo: true,
      explicacao: 'Dentro do prazo (tolerância de 1 dia após o vencimento).',
    }
  }
  const multa = Number((valor * 0.1).toFixed(2))
  const juros = Number((valor * 0.01 * (diasAtraso / 30)).toFixed(2))
  const correcao = ipcaPct > 0 ? Number((valor * (ipcaPct / 100)).toFixed(2)) : 0
  const total = Number((multa + juros + correcao).toFixed(2))
  return {
    diasAtraso, multa, juros, correcao, total,
    dentroDoPrazo: false,
    explicacao:
      `Atraso de ${diasAtraso} dia(s): multa 10% R$ ${multa.toFixed(2)} + ` +
      `juros 1% ao mês pro-rata R$ ${juros.toFixed(2)}` +
      (correcao > 0 ? ` + IPCA ${ipcaPct}% R$ ${correcao.toFixed(2)}` : '') +
      ` = R$ ${total.toFixed(2)}`,
  }
}
