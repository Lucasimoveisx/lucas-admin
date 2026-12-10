// Pix copia e cola (BR Code / EMV) — implementação real, sem convênio bancário.
// O dinheiro vai direto para a conta da chave Pix cadastrada; o boleto
// bancário continua SIMULADO (sem convênio, não compensa em banco).

export type TipoChavePix = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'

function onlyDigits(v: string) {
  return v.replace(/\D/g, '')
}

function validCpfDigits(d: string) {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const calc = (base: string, factor: number) => {
    let sum = 0
    for (const ch of base) sum += Number(ch) * factor--
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return calc(d.slice(0, 9), 10) === Number(d[9]) && calc(d.slice(0, 10), 11) === Number(d[10])
}

function validCnpjDigits(d: string) {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const calc = (base: string) => {
    const weights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    let sum = 0
    for (let i = 0; i < base.length; i++) sum += Number(base[i]) * weights[weights.length - base.length + i]
    const r = sum % 11
    return (r < 2 ? 0 : 11 - r)
  }
  return calc(d.slice(0, 12)) === Number(d[12]) && calc(d.slice(0, 13)) === Number(d[13])
}

/** Valida e normaliza a chave conforme o tipo. Lança erro claro se inválida. */
export function normalizarChavePix(chave: string, tipo: TipoChavePix): string {
  const v = chave.trim()
  switch (tipo) {
    case 'cpf': {
      const d = onlyDigits(v)
      if (!validCpfDigits(d)) throw new Error('CPF inválido como chave Pix.')
      return d
    }
    case 'cnpj': {
      const d = onlyDigits(v)
      if (!validCnpjDigits(d)) throw new Error('CNPJ inválido como chave Pix.')
      return d
    }
    case 'telefone': {
      // +55 + DDD + número, sem formatação
      let d = onlyDigits(v)
      if (d.startsWith('55') && d.length >= 12) return '+' + d
      if (d.length >= 10 && d.length <= 11) return '+55' + d
      throw new Error('Telefone inválido como chave Pix. Use DDD + número.')
    }
    case 'email': {
      const e = v.toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('E-mail inválido como chave Pix.')
      return e
    }
    case 'aleatoria': {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) {
        throw new Error('Chave aleatória inválida. Formato esperado: UUID.')
      }
      return v.toLowerCase()
    }
  }
}

function crc16(str: string): string {
  let crc = 0xffff
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

const campo = (id: string, valor: string) =>
  id + String(valor.length).padStart(2, '0') + valor

export interface PixPayloadInput {
  chavePix: string
  tipoChave: TipoChavePix
  beneficiario: string // até 25 caracteres, sem acento
  cidade: string // até 15 caracteres, sem acento
  valor: number // > 0
  txid?: string // até 25 caracteres; padrão ADM + timestamp
}

export function semAcento(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Gera o Pix copia e cola (BR Code) a partir da chave já normalizada. */
export function gerarPixCopiaCola(input: PixPayloadInput): string {
  const chave = normalizarChavePix(input.chavePix, input.tipoChave)
  if (!(input.valor > 0)) throw new Error('Valor do Pix precisa ser maior que zero.')
  const beneficiario = semAcento(input.beneficiario).slice(0, 25)
  const cidade = semAcento(input.cidade).slice(0, 15)
  if (!beneficiario) throw new Error('Beneficiário vazio.')
  const txid = (input.txid ?? `ADM${Date.now()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 25)
  const gui = campo('00', 'BR.GOV.BCB.PIX') + campo('01', chave)
  let payload = ''
  payload += campo('00', '01')
  payload += campo('26', gui)
  payload += campo('52', '0000')
  payload += campo('53', '986')
  payload += campo('54', input.valor.toFixed(2))
  payload += campo('58', 'BR')
  payload += campo('59', beneficiario)
  payload += campo('60', cidade)
  payload += campo('62', campo('05', txid))
  payload += '6304'
  return payload + crc16(payload)
}

/** Decodifica um Pix copia e cola para conferir beneficiário/valor antes de pagar. */
export function decodificarPix(codigo: string) {
  const chave = codigo.match(/BR\.GOV\.BCB\.PIX.{2}(\d{2})([^\d][^0-9]{0,76}|\d+)/)
  const valor = codigo.match(/540(\d)(\d+\.\d{2})/)
  const nome = codigo.match(/59(\d{2})(.{1,25})/)
  return {
    chave: chave ? chave[2] : null,
    valor: valor ? Number(valor[2]) : null,
    beneficiario: nome ? nome[2] : null,
  }
}
