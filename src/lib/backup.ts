// Backup exportar/restaurar JSON com checksum SHA-256.
// Acessos, senhas e sessões NUNCA entram no backup.
import { supabase } from './supabase'

export const TABELAS_BACKUP = [
  'imoveis',
  'contratos',
  'cobrancas',
  'boletos',
  'contas_recebimento',
  'repasses',
  'chamados',
  'laudos_vistoria',
  'chamado_mensagens',
  'contas_consumo',
  'config_lembretes',
  'envios_lembrete',
  'convites',
] as const

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface BackupFile {
  versao: 1
  app: 'lucas-imoveis-admin-standalone'
  exportado_em: string
  dados: Record<string, unknown[]>
  checksum: string
}

export async function exportarBackup(): Promise<BackupFile> {
  const dados: Record<string, unknown[]> = {}
  for (const tabela of TABELAS_BACKUP) {
    const { data, error } = await supabase.from(tabela).select('*')
    if (error) throw new Error(`Falha ao exportar ${tabela}: ${error.message}`)
    dados[tabela] = (data ?? []) as unknown[]
  }
  const corpo = JSON.stringify(dados)
  const checksum = await sha256Hex(corpo)
  return { versao: 1, app: 'lucas-imoveis-admin-standalone', exportado_em: new Date().toISOString(), dados, checksum }
}

export async function validarBackup(arquivo: BackupFile): Promise<void> {
  if (arquivo.app !== 'lucas-imoveis-admin-standalone' || arquivo.versao !== 1) {
    throw new Error('Arquivo de backup incompatível com este sistema.')
  }
  const checksum = await sha256Hex(JSON.stringify(arquivo.dados))
  if (checksum !== arquivo.checksum) {
    throw new Error('Backup corrompido: checksum não confere. Não foi restaurado nada.')
  }
}

export function baixarJson(nome: string, conteudo: unknown) {
  const blob = new Blob([JSON.stringify(conteudo, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}
