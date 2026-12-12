import { useEffect, useState, type ReactNode } from 'react'
import { supabase, type Profile } from '../lib/supabase'
import StatusBadge from '../components/StatusBadge'
import { gerarPixCopiaCola, normalizarChavePix, type TipoChavePix } from '../lib/pix'
import { qrCodePix, baixarDataUrl } from '../lib/qrcode'
import { montarEmailPreview, type DadosEmailPreview } from '../lib/emailLembrete'
import {
  montarMensagemWhatsApp,
  copiarParaAreaTransferencia,
  registrarEnvioWhatsApp,
  jaEnviado,
  momentoHoje,
} from '../lib/whatsapp'
import { prorataDias, porLeitura, porRateio, valorMensalComProrata, taxaAdministracao, encargosAtraso } from '../lib/proporcional'
import { exportarBackup, validarBackup, baixarJson, type BackupFile } from '../lib/backup'
import { registrarAuditoria } from '../lib/auditoria'
import { formatarReais, formatarData, formatarDataHora, hojeISO, somarDias, somarMeses } from '../lib/formatar'
import { TIPOS_IMOVEL, rotuloTipoImovel, INDICES_REAJUSTE, GARANTIAS, ROTULO_GARANTIA, TIPOS_CONTRATO, tipoContrato, ehLocacao, rotuloTipoContrato, type TipoContrato } from '../lib/imoveis'
import {
  listarConvites,
  criarConvite,
  revogarConvite,
  copiarTexto,
  linkConvite,
  linkEmailConvite,
  statusConvite,
  ROTULO_PAPEL,
  gerarCodigoConvite,
  gerarCodigoPortal,
  type Convite,
  type Papel,
} from '../lib/convites'
import { consultarPortal, type DadosPortal, type BoletoPortal } from '../lib/portal'
import {
  extrairTextoPdf,
  interpretarTexto,
  mesclarLeituras,
  validarDados,
  linhasRevisao,
  rotuloTipoDocumento,
  type DadosMesclados,
  type ImovelExtraido,
} from '../lib/contratosPdf'
import {
  listarAnexos,
  enviarAnexo,
  baixarAnexo,
  excluirAnexo,
  vincularAnexoContrato,
  erroAnexoAmigavel,
  ROTULO_TIPO_ANEXO,
  type AnexoContrato,
  type TipoAnexo,
} from '../lib/anexos'
import Agenda from './Agenda'
import DocumentosFinanceiros from './DocumentosFinanceiros'
import Notificacoes from './Notificacoes'
import AgendaContatos from './AgendaContatos'
import Seguros from './Seguros'
import { contarNaoLidas } from '../lib/notificacoes'
import {
  gerarEventosAutomaticos,
  tarefaParaEvento,
  aplicarEstado,
  filtrarCategorias,
} from '../lib/agenda'

type Row = Record<string, unknown>
const ABAS = ['Visão Geral', 'Agenda', 'Imóveis', 'Contatos', 'Contratos', 'Anexos', 'Financeiro', 'Documentos & Relatórios', 'Chamados', 'Notificações', 'Demandas', 'Boletos & Pix', 'Consumo', 'Lembretes', 'Backup & Segurança', 'Gerenciador de acessos', 'Auditoria', 'Seguros'] as const

// Abas de uso diário (primeira linha da navegação); as demais caem na
// segunda linha sozinhas — uma aba nova não precisa de ajuste aqui.
const ABAS_PRIMARIAS: (typeof ABAS)[number][] = ['Visão Geral', 'Agenda', 'Financeiro', 'Contratos', 'Imóveis']

// Rótulo curto das abas no celular (<640px): só a primeira palavra.
const ROTULO_CURTO: Record<string, string> = {
  'Visão Geral': 'Visão',
  'Boletos & Pix': 'Boletos',
  'Backup & Segurança': 'Backup',
  'Gerenciador de acessos': 'Acessos',
  'Documentos & Relatórios': 'Documentos',
  'Notificações': 'Avisos',
}

// Setores da página principal: cartões pequenos de atalho (3 por linha
// no desktop, 2 no celular), no estilo da referência aprovada por
// Lucas, mantendo verde/dourado. Ícones são SVG próprios (sem lib).
type Aba = (typeof ABAS)[number]
const SETORES: { titulo: string; itens: { aba: Aba; titulo: string; descricao: string; icone: string; cor: number }[] }[] = [
  {
    titulo: 'Operação',
    itens: [
      { aba: 'Agenda', titulo: 'Agenda', descricao: 'Hoje, atrasos e próximos passos', cor: 1, icone: 'M5 3v3M19 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z' },
      { aba: 'Contratos', titulo: 'Contratos', descricao: 'Locação, administração e intermediação', cor: 2, icone: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5' },
      { aba: 'Imóveis', titulo: 'Imóveis', descricao: 'Carteira e disponibilidade', cor: 3, icone: 'M4 11l8-7 8 7M6 9v11h12V9M10 20v-6h4v6' },
      { aba: 'Chamados', titulo: 'Chamados', descricao: 'Manutenção e responsabilidades', cor: 4, icone: 'M12 3l10 18H2zM12 10v5M12 18h.01' },
      { aba: 'Demandas', titulo: 'Demandas', descricao: 'Pedidos e acompanhamentos', cor: 5, icone: 'M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11' },
    ],
  },
  {
    titulo: 'Financeiro',
    itens: [
      { aba: 'Financeiro', titulo: 'Financeiro', descricao: 'Cobranças, baixas e demonstrativos', cor: 3, icone: 'M4 7h16v12H4zM4 7a2 2 0 0 1 2-2h12v4M16 14h.01' },
      { aba: 'Boletos & Pix', titulo: 'Boletos & Pix', descricao: 'Pix, QR Code e envios', cor: 1, icone: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v.01M14 20h.01M20 20v.01' },
      { aba: 'Documentos & Relatórios', titulo: 'Documentos', descricao: 'Contas, comprovantes e relatórios', cor: 6, icone: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
      { aba: 'Seguros', titulo: 'Seguros', descricao: 'Apólices e renovações', cor: 2, icone: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6zM9 12l2 2 4-4' },
    ],
  },
  {
    titulo: 'Pessoas',
    itens: [
      { aba: 'Contatos', titulo: 'Contatos', descricao: 'Condomínio, portaria e prestadores', cor: 5, icone: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM3 21v-1a6 6 0 0 1 6-6h1M16 4a4 4 0 0 1 0 7M21 21v-1a6 6 0 0 0-3-5.2' },
      { aba: 'Gerenciador de acessos', titulo: 'Acessos', descricao: 'Convites e permissões', cor: 4, icone: 'M15 10a5 5 0 1 0 3.6 7.6L21 20v-3h-3v-3h-2.4A5 5 0 0 0 15 10ZM7 10h.01' },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { aba: 'Anexos', titulo: 'Anexos', descricao: 'Contratos e termos em PDF', cor: 6, icone: 'M20 12l-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8L12 4.4a3.7 3.7 0 0 1 5.2 5.2l-8.2 8.2a1.8 1.8 0 0 1-2.6-2.6l7.4-7.4' },
      { aba: 'Notificações', titulo: 'Notificações', descricao: 'Avisos de novos chamados', cor: 4, icone: 'M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10 20a2.2 2.2 0 0 0 4 0' },
      { aba: 'Lembretes', titulo: 'Lembretes', descricao: 'E-mails e mensagens de cobrança', cor: 1, icone: 'M4 6h16v12H4zM4 7l8 6 8-6' },
      { aba: 'Consumo', titulo: 'Consumo', descricao: 'Água, luz, gás e rateios', cor: 3, icone: 'M13 2L4 14h6l-1 8 9-12h-6z' },
      { aba: 'Backup & Segurança', titulo: 'Backup', descricao: 'Cópia e segurança dos dados', cor: 2, icone: 'M12 3c5 0 8 1.3 8 3s-3 3-8 3-8-1.3-8-3 3-3 8-3ZM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' },
      { aba: 'Auditoria', titulo: 'Auditoria', descricao: 'Histórico de ações no sistema', cor: 5, icone: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4' },
    ],
  },
]
const ROTULO_COLUNA: Record<string, string> = {
  id: '#',
  titulo: 'Imóvel',
  tipo: 'Tipo',
  endereco: 'Endereço',
  bairro: 'Bairro',
  cidade: 'Cidade',
  proprietario_nome: 'Proprietário',
  aluguel: 'Aluguel',
  condominio: 'Condomínio',
  iptu_mensal: 'IPTU mensal',
  area_privativa: 'Área (m²)',
  vagas_garagem: 'Vagas',
  quartos: 'Quartos',
  matricula: 'Matrícula',
  status: 'Status',
  inquilino_nome: 'Inquilino(a)',
  inquilino_email: 'E-mail',
  locador_nome: 'Proprietário',
  inicio: 'Início',
  fim: 'Fim',
  dia_vencimento: 'Vencimento (dia)',
  indice: 'Índice',
  garantia: 'Garantia',
  caucao_valor: 'Caução',
  taxa_admin_pct: 'Taxa (%)',
  taxa_a_partir_do_aluguel: 'Taxa a partir do',
  codigo_portal: 'Código do portal',
  competencia: 'Mês',
  descricao: 'Descrição',
  valor: 'Valor',
  vencimento: 'Vencimento',
  pago_em: 'Pago em',
  forma_pagamento: 'Forma de pagamento',
  beneficiario: 'Beneficiário',
  tipo_chave_pix: 'Tipo da chave',
  chave_pix: 'Chave Pix',
  protocolo: 'Protocolo',
  prioridade: 'Prioridade',
  responsavel_lei: 'Responsável (lei)',
  concessionaria: 'Concessionária',
  leitura_anterior: 'Leitura anterior',
  leitura_atual: 'Leitura atual',
  consumo: 'Consumo',
  valor_total: 'Valor total',
  acao: 'Ação',
  entidade: 'Onde',
  usuario_nome: 'Quem',
  detalhe: 'Detalhe',
  created_at: 'Quando',
  nome: 'Nome',
  email: 'E-mail',
  telefone: 'Telefone',
  papel: 'Papel',
  responsavel: 'Responsável',
  ativo: 'Ativo',
  bruto: 'Recebido (bruto)',
  taxa_valor: 'Taxa',
  liquido: 'Líquido',
  taxa_pct: 'Taxa (%)',
  rotulo: 'Conta',
  banco: 'Banco',
  agencia: 'Agência',
  conta: 'Conta',
  tipo_conta: 'Tipo da conta',
  titular_nome: 'Titular',
  padrao: 'Padrão',
  contrato_id: 'Contrato',
  ultimo_acesso: 'Último acesso',
  tipo_documento: 'Documento',
  nome_arquivo: 'Arquivo',
  tamanho_bytes: 'Tamanho',
  momento: 'Momento',
  destinatario: 'Para',
  erro: 'Erro',
}

const ROTULO_TIPO_GERAL: Record<string, string> = {
  apartamento: 'Apartamento',
  kitnet: 'Kitnet / Studio',
  casa: 'Casa',
  sobrado: 'Sobrado',
  cobertura: 'Cobertura',
  comercial: 'Comercial / Loja',
  galpao: 'Galpão',
  terreno: 'Terreno',
  condominio: 'Condomínio',
  iptu: 'IPTU',
  outros: 'Outros',
  manutencao: 'Manutenção',
  financeiro: 'Financeiro',
  contrato: 'Contrato',
  documentos: 'Documentos',
  vistoria: 'Vistoria',
  vizinhanca: 'Vizinhança',
  luz: 'Luz',
  agua: 'Água',
  gas: 'Gás',
  internet: 'Internet',
  telefone: 'Telefone',
  locacao: 'Locação',
  administracao: 'Administração',
  intermediacao: 'Intermediação',
  termo: 'Termo',
}

const ROTULO_STATUS: Record<string, string> = {
  vago: 'Vago',
  alugado: 'Alugado',
  manutencao: 'Em manutenção',
  ativo: 'Ativo',
  aguardando_chaves: 'Aguardando chaves',
  encerrado: 'Encerrado',
  pendente: 'Pendente',
  pago: 'Pago',
  cancelado: 'Cancelado',
  atrasado: 'Atrasado',
  aberto: 'Aberto',
  em_analise: 'Em análise',
  direcionado: 'Direcionado',
  aguardando_retorno: 'Aguardando retorno',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
  rateada: 'Rateada',
  paga: 'Paga',
  enviado: 'Enviado',
  erro: 'Erro',
  ignorado: 'Ignorado',
}

const ROTULO_MOMENTO: Record<string, string> = {
  antes: 'Antes do vencimento',
  dia: 'No dia do vencimento',
  depois: 'Depois do vencimento',
  manual: 'Manual (hoje)',
  teste: 'Teste',
}

const COLUNAS_VALOR = new Set(['aluguel', 'condominio', 'iptu_mensal', 'valor', 'valor_total', 'bruto', 'taxa_valor', 'liquido', 'caucao_valor'])

/** Texto da célula: R$ em pt-BR, datas em pt-BR, rótulos em português. */
function formatarCelula(coluna: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (coluna === 'condominio' && Number(valor) === 0) return '—'
  if (COLUNAS_VALOR.has(coluna)) return formatarReais(Number(valor))
  if (coluna === 'area_privativa') return `${Number(valor).toLocaleString('pt-BR')} m²`
  if (coluna === 'taxa_a_partir_do_aluguel') return `${valor}º aluguel`
  if (coluna === 'taxa_admin_pct' || coluna === 'taxa_pct') return `${valor}%`
  if (coluna === 'tipo') return ROTULO_TIPO_GERAL[String(valor)] ?? String(valor)
  if (coluna === 'ativo') return valor ? 'Ativo' : 'Inativo'
  if (coluna === 'garantia') return ROTULO_GARANTIA[String(valor)] ?? String(valor)
  if (coluna === 'status') return ROTULO_STATUS[String(valor)] ?? String(valor)
  if (coluna === 'momento') return ROTULO_MOMENTO[String(valor)] ?? String(valor)
  if (coluna === 'papel') return ROTULO_PAPEL[String(valor) as Papel] ?? String(valor)
  if (coluna === 'responsavel_lei') return valor === 'locador' ? 'Locador' : valor === 'locatario' ? 'Inquilino(a)' : 'A classificar'
  if (coluna === 'contrato_id') {
    const s = String(valor)
    return s.startsWith('Contrato') ? s : `Contrato ${s}`
  }
  if (coluna === 'competencia' && /^\d{4}-\d{2}$/.test(String(valor))) {
    const [ano, mes] = String(valor).split('-').map(Number)
    return new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '')
  }
  if (coluna === 'inicio' || coluna === 'fim' || coluna === 'vencimento' || coluna === 'pago_em') return formatarData(valor)
  if (coluna === 'created_at' || coluna === 'ultimo_acesso') return formatarDataHora(valor)
  if (coluna === 'tamanho_bytes') {
    const kb = Number(valor) / 1024
    if (!Number.isFinite(kb) || kb <= 0) return '—'
    return kb >= 1024
      ? `${(kb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
      : `${Math.max(1, Math.round(kb))} KB`
  }
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não'
  return String(valor)
}

/** Mensagem de erro em português simples, sem o texto técnico do banco. */
function textoErro(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message)
  return ''
}

function erroAmigavel(err: unknown, padrao: string): string {
  const m = textoErro(err)
  if (/row-level security/i.test(m)) return 'Sem permissão para salvar. Fale com o responsável.'
  if (/duplicate key|23505/.test(m)) return 'Já existe um registro com esses dados.'
  if (/foreign key|violates foreign key|23503/.test(m)) return 'Não é possível excluir: há registros vinculados a este item.'
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Verifique a internet e tente de novo.'
  return m || padrao
}

/** Nome da coluna que o banco recusou por não existir (migration ainda não aplicada). */
function colunaInexistente(err: unknown): string | null {
  const m = textoErro(err)
  const achado = m.match(/Could not find the '(\w+)' column/i) ?? m.match(/column "?(\w+)"? does not exist/i)
  return achado ? achado[1] : null
}

function Tabela({ linhas, colunas, vazio, acoes }: { linhas: Row[]; colunas: string[]; vazio?: string; acoes?: (linha: Row) => ReactNode }) {
  if (!linhas.length) return <p className="muted">{vazio ?? 'Nenhum registro.'}</p>
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{colunas.map((c) => <th key={c} className={COLUNAS_VALOR.has(c) ? 'num' : undefined}>{ROTULO_COLUNA[c] ?? c.replace(/_/g, ' ')}</th>)}{acoes && <th>Ações</th>}</tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>{colunas.map((c) => (
              <td key={c} className={COLUNAS_VALOR.has(c) ? 'num' : undefined}>
                {c === 'status' ? <StatusBadge valor={String(l[c])} rotulo={formatarCelula(c, l[c])} />
                  : c === 'ativo' ? <StatusBadge valor={l[c] ? 'ativo' : 'inativo'} rotulo={formatarCelula(c, l[c])} />
                  : formatarCelula(c, l[c])}
              </td>
            ))}{acoes && <td><div className="acao-linha">{acoes(l)}</div></td>}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface NovoImovel {
  titulo: string
  tipo: string
  endereco: string
  bairro: string
  cidade: string
  proprietario_nome: string
  aluguel: number
  condominio: number
  iptu_mensal: number
  area_privativa: number
  vagas_garagem: number
  quartos: number
  matricula: string
  observacao: string
}

const IMOVEL_VAZIO: NovoImovel = {
  titulo: '', tipo: 'apartamento', endereco: '', bairro: '', cidade: 'Jundiaí',
  proprietario_nome: '', aluguel: 0, condominio: 0, iptu_mensal: 0,
  area_privativa: 0, vagas_garagem: 0, quartos: 0, matricula: '', observacao: '',
}

interface NovoContrato {
  imovel_id: string
  tipo: TipoContrato
  ativo: boolean // ligado = ativo; desligado = aguardando chaves
  inquilino_nome: string
  inquilino_email: string
  inquilino_contato: string
  locador_nome: string
  inicio: string
  fim: string
  dia_vencimento: number
  aluguel: number
  indice: string
  garantia: string
  caucao_valor: number
  taxa_admin_pct: number
  taxa_a_partir_do_aluguel: number
  lembretes_ativos: boolean
  observacao: string
}

const CONTRATO_VAZIO: NovoContrato = {
  imovel_id: '', tipo: 'locacao', ativo: false, inquilino_nome: '', inquilino_email: '', inquilino_contato: '',
  locador_nome: '', inicio: '', fim: '', dia_vencimento: 12, aluguel: 0,
  indice: 'ipca', garantia: 'caucao', caucao_valor: 0, taxa_admin_pct: 10,
  taxa_a_partir_do_aluguel: 2, lembretes_ativos: false, observacao: '',
}

// Rascunho do contrato: só o que foi digitado e ainda não salvo, guardado
// neste aparelho para não se perder se a tela fechar. O dado de verdade
// fica no banco — o rascunho some assim que o contrato é salvo.
const CHAVE_RASCUNHO_CONTRATO = 'rascunho:contrato'

function lerRascunhoContrato(): NovoContrato {
  try {
    const salvo = localStorage.getItem(CHAVE_RASCUNHO_CONTRATO)
    if (!salvo) return CONTRATO_VAZIO
    return { ...CONTRATO_VAZIO, ...(JSON.parse(salvo) as Partial<NovoContrato>) }
  } catch {
    return CONTRATO_VAZIO
  }
}

const TIPOS_CHAMADO = [
  { valor: 'manutencao', rotulo: 'Manutenção' },
  { valor: 'financeiro', rotulo: 'Financeiro' },
  { valor: 'contrato', rotulo: 'Contrato' },
  { valor: 'documentos', rotulo: 'Documentos' },
  { valor: 'vistoria', rotulo: 'Vistoria' },
  { valor: 'vizinhanca', rotulo: 'Vizinhança' },
] as const

const PRIORIDADES = [
  { valor: 'baixa', rotulo: 'Baixa' },
  { valor: 'media', rotulo: 'Média' },
  { valor: 'alta', rotulo: 'Alta' },
  { valor: 'urgente', rotulo: 'Urgente' },
] as const

const STATUS_CHAMADO = [
  { valor: 'em_analise', rotulo: 'Em análise' },
  { valor: 'direcionado', rotulo: 'Direcionado ao responsável' },
  { valor: 'aguardando_retorno', rotulo: 'Aguardando retorno' },
  { valor: 'resolvido', rotulo: 'Resolvido' },
  { valor: 'fechado', rotulo: 'Fechado' },
] as const

export default function Admin({ perfil, onSair }: { perfil: Profile; onSair: () => void }) {
  const [aba, setAba] = useState<(typeof ABAS)[number]>('Visão Geral')
  const [naoLidas, setNaoLidas] = useState(0)
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [cobrancas, setCobrancas] = useState<Row[]>([])
  const [boletos, setBoletos] = useState<Row[]>([])
  const [chamados, setChamados] = useState<Row[]>([])
  const [consumo, setConsumo] = useState<Row[]>([])
  const [acessos, setAcessos] = useState<Row[]>([])
  const [convites, setConvites] = useState<Convite[]>([])
  const [auditoria, setAuditoria] = useState<Row[]>([])
  const [seguros, setSeguros] = useState<Row[]>([])
  const [config, setConfig] = useState<Row | null>(null)
  const [historicoEnvios, setHistoricoEnvios] = useState<Row[]>([])
  const [contasRecebimento, setContasRecebimento] = useState<Row[]>([])
  const [repasses, setRepasses] = useState<Row[]>([])
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')
  const [qr, setQr] = useState('')
  const [carregandoInicial, setCarregandoInicial] = useState(true)
  // Agenda (migration 0007): tarefas manuais, estado dos eventos
  // automáticos (feito/ignorado/adiado) e interruptores de categoria.
  const [tarefasAgenda, setTarefasAgenda] = useState<Row[]>([])
  const [conclusoesAgenda, setConclusoesAgenda] = useState<Row[]>([])
  const [agendaConfig, setAgendaConfig] = useState<Row | null>(null)
  const [agendaPronta, setAgendaPronta] = useState(false)

  function limparMensagens() { setMsg(''); setErro('') }

  async function carregar() {
    const [i, c, co, b, ch, cs, au, cfg, cr, rp, ev] = await Promise.all([
      supabase.from('imoveis').select('*').order('id'),
      supabase.from('contratos').select('*').order('id'),
      supabase.from('cobrancas').select('*').order('vencimento'),
      supabase.from('boletos').select('*').order('id'),
      supabase.from('chamados').select('*').order('id'),
      supabase.from('contas_consumo').select('*').order('id'),
      supabase.from('auditoria').select('*').order('id', { ascending: false }).limit(50),
      supabase.from('config_lembretes').select('*').limit(1).single(),
      supabase.from('contas_recebimento').select('*').order('id'),
      supabase.from('repasses').select('*').order('competencia', { ascending: false }),
      supabase.from('envios_lembrete').select('*').order('id', { ascending: false }).limit(100),
    ])
    // Perfis com último acesso (migration 0005); sem ela, busca sem a coluna.
    let perfis = await supabase.from('profiles').select('id,nome,email,telefone,papel,responsavel,ativo,ultimo_acesso')
    if (perfis.error && /ultimo_acesso/i.test(perfis.error.message)) {
      perfis = await supabase.from('profiles').select('id,nome,email,telefone,papel,responsavel,ativo')
    }
    const a = perfis
    setImoveis((i.data ?? []) as Row[]); setContratos((c.data ?? []) as Row[])
    setCobrancas((co.data ?? []) as Row[]); setBoletos((b.data ?? []) as Row[])
    setChamados((ch.data ?? []) as Row[]); setConsumo((cs.data ?? []) as Row[])
    setAcessos((a.data ?? []) as Row[]); setAuditoria((au.data ?? []) as Row[])
    setConfig((cfg.data ?? null) as Row | null)
    setContasRecebimento((cr.data ?? []) as Row[]); setRepasses((rp.data ?? []) as Row[])
    setHistoricoEnvios((ev.data ?? []) as Row[])
    // Seguros (migration 0012): sem a tabela, a lista fica vazia e a aba
    // Seguros avisa para rodar a migration — não trava o carregamento.
    try {
      const sg = await supabase.from('seguros').select('*').order('data_renovacao')
      if (!sg.error) setSeguros((sg.data ?? []) as Row[])
    } catch { /* sem a tabela, a aba Seguros avisa sozinha */ }
    // Se alguma lista não carregou, avisa — antes a tela só mostrava zeros.
    // (A falta de linha em config_lembretes é normal no começo e não conta aqui.)
    const falhas = [i, c, co, b, ch, cs, a, au, cr, rp, ev].filter((r) => r.error)
    if (falhas.length) setErro('Não consegui carregar os dados do banco. Verifique a internet e recarregue a página.')
    void carregarAnexos()
    // Agenda (migration 0007): sem as tabelas, a aba mostra só os eventos
    // automáticos e desliga concluir/ignorar/adiar e as tarefas manuais.
    try {
      const [tg, cn, cfgA] = await Promise.all([
        supabase.from('tarefas_agenda').select('*').order('data'),
        supabase.from('agenda_conclusoes').select('*'),
        supabase.from('agenda_config').select('*').limit(1).single(),
      ])
      if (tg.error || cn.error) throw new Error('tabelas da agenda ausentes')
      setTarefasAgenda((tg.data ?? []) as Row[])
      setConclusoesAgenda((cn.data ?? []) as Row[])
      setAgendaConfig((cfgA.data ?? null) as Row | null)
      setAgendaPronta(true)
    } catch {
      setTarefasAgenda([]); setConclusoesAgenda([]); setAgendaConfig(null); setAgendaPronta(false)
    }
    try {
      setConvites(await listarConvites())
    } catch {
      setConvites([]) // tabela convites ainda não criada (rode a migration 0002)
    }
  }

  useEffect(() => {
    let ativo = true
    ;(async () => {
      await carregar()
      if (ativo) setCarregandoInicial(false)
    })()
    return () => { ativo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Selo de notificações não lidas na aba (atualiza a cada troca de aba).
  useEffect(() => {
    let ativo = true
    ;(async () => {
      try {
        const n = await contarNaoLidas()
        if (ativo) setNaoLidas(n)
      } catch { if (ativo) setNaoLidas(0) }
    })()
    return () => { ativo = false }
  }, [aba])

  // --- Imóvel (qualquer tipo; condomínio opcional) ---
  const [imovel, setImovel] = useState<NovoImovel>(IMOVEL_VAZIO)
  async function salvarImovel(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    const payload: Record<string, unknown> = {
      titulo: imovel.titulo.trim(),
      tipo: imovel.tipo,
      endereco: imovel.endereco.trim(),
      bairro: imovel.bairro.trim() || null,
      cidade: imovel.cidade.trim() || 'Jundiaí',
      proprietario_nome: imovel.proprietario_nome.trim(),
      aluguel: imovel.aluguel,
      condominio: imovel.condominio,
      iptu_mensal: imovel.iptu_mensal,
      iptu_parcela_a_confirmar: true,
      area_privativa: imovel.area_privativa > 0 ? imovel.area_privativa : null,
      vagas_garagem: imovel.vagas_garagem,
      quartos: imovel.quartos > 0 ? imovel.quartos : null,
      matricula: imovel.matricula.trim() || null,
      observacao: imovel.observacao.trim() || null,
      status: 'vago',
    }
    // O banco pode ainda não ter as colunas novas (migration 0003): se ele
    // recusar uma coluna, tenta de novo sem ela e avisa — nunca trava.
    const ignorados: string[] = []
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const { error } = await supabase.from('imoveis').insert(payload)
      if (!error) {
        await registrarAuditoria('criar', 'imoveis', undefined, imovel.titulo)
        setImovel(IMOVEL_VAZIO)
        setMsg(
          ignorados.length
            ? `Imóvel cadastrado. Atenção: os campos ${ignorados.join(', ')} não foram salvos — o banco ainda não tem essas colunas (aplique a migration 0003 no Supabase).`
            : 'Imóvel cadastrado. Próximo passo: criar o contrato na aba Contratos.',
        )
        carregar()
        return
      }
      const coluna = colunaInexistente(error)
      if (coluna && coluna in payload) {
        delete payload[coluna]
        ignorados.push(coluna)
        continue
      }
      setErro(erroAmigavel(error, 'Não consegui cadastrar o imóvel.'))
      return
    }
    setErro('Não consegui cadastrar o imóvel. Tente de novo.')
  }

  // --- Contrato ---
  const [novoContrato, setNovoContrato] = useState<NovoContrato>(lerRascunhoContrato)
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { localStorage.setItem(CHAVE_RASCUNHO_CONTRATO, JSON.stringify(novoContrato)) } catch { /* sem espaço: ignora */ }
    }, 400)
    return () => window.clearTimeout(t)
  }, [novoContrato])

  function limparContrato() {
    localStorage.removeItem(CHAVE_RASCUNHO_CONTRATO)
    setNovoContrato(CONTRATO_VAZIO)
  }

  // Gera um código de portal único (6 caracteres). Devolve null se não conseguir.
  async function gerarCodigoPortalUnico(): Promise<string | null> {
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const candidato = gerarCodigoPortal()
      const { data } = await supabase.from('contratos').select('id').eq('codigo_portal', candidato).maybeSingle()
      if (!data) return candidato
    }
    return null
  }

  // Insere o contrato no banco. A trava é por tipo: um imóvel pode ter
  // locação, administração e intermediação ao mesmo tempo, mas não duas
  // locações no mesmo período — ativas ou aguardando chaves. Só a locação
  // ATIVA ganha código de portal (administração, intermediação e locação
  // aguardando chaves são documentais). Devolve o id e o código, ou o
  // texto do erro em português simples.
  async function inserirContrato(c: NovoContrato): Promise<{ id: number; codigo: string | null } | string> {
    const tipo = c.tipo
    const statusNovo = c.ativo ? 'ativo' : 'aguardando_chaves'
    const sobrepoe = contratos.some((ct) => {
      if (Number(ct.imovel_id) !== Number(c.imovel_id)) return false
      if (String(ct.status) !== 'ativo' && String(ct.status) !== 'aguardando_chaves') return false
      if (tipoContrato(ct) !== tipo) return false
      return c.inicio <= String(ct.fim) && c.fim >= String(ct.inicio)
    })
    if (sobrepoe) return `Este imóvel já tem um contrato de ${rotuloTipoContrato(tipo)} nesse período (ativo ou aguardando chaves). Encerre o contrato atual ou ajuste as datas.`
    // Código do portal: 6 caracteres, só para locação ativa.
    let codigo: string | null = null
    if (tipo === 'locacao' && c.ativo) {
      codigo = await gerarCodigoPortalUnico()
      if (!codigo) return 'Não consegui gerar o código do portal. Tente de novo.'
    }
    const payload: Record<string, unknown> = {
      imovel_id: Number(c.imovel_id),
      tipo,
      inquilino_nome: c.inquilino_nome.trim(),
      inquilino_email: c.inquilino_email.trim() || null,
      inquilino_contato: c.inquilino_contato.trim() || null,
      locador_nome: c.locador_nome.trim(),
      inicio: c.inicio,
      fim: c.fim,
      dia_vencimento: c.dia_vencimento,
      aluguel: c.aluguel,
      indice: c.indice,
      garantia: c.garantia,
      caucao_valor: c.caucao_valor,
      taxa_admin_pct: c.taxa_admin_pct,
      taxa_a_partir_do_aluguel: c.taxa_a_partir_do_aluguel,
      codigo_portal: codigo,
      lembretes_ativos: c.lembretes_ativos,
      observacao: c.observacao.trim() || null,
      status: statusNovo,
    }
    // O banco pode ainda não ter a coluna tipo (migration 0008): se ele
    // recusar a coluna, tenta de novo sem ela e avisa — nunca trava.
    let semTipo = false
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const { data: criado, error } = await supabase.from('contratos').insert(payload).select('id').single()
      if (!error) {
        const resultado = { id: Number((criado as { id?: number } | null)?.id), codigo }
        if (semTipo) {
          setMsg('Contrato cadastrado, mas o tipo não foi salvo — o banco ainda não tem essa coluna (aplique a migration 0008 no Supabase).')
        }
        return resultado
      }
      if (error.code === '23505' || /duplicate key/i.test(error.message)) {
        return 'O código do portal colidiu com outro contrato. Tente salvar de novo.'
      }
      if (colunaInexistente(error) === 'tipo' && 'tipo' in payload) {
        delete payload.tipo
        semTipo = true
        continue
      }
      return erroAmigavel(error, 'Não consegui cadastrar o contrato.')
    }
    return 'Não consegui cadastrar o contrato. Tente de novo.'
  }

  async function salvarContrato(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    const c = novoContrato
    if (!c.imovel_id) return setErro('Escolha o imóvel do contrato na lista.')
    if (!c.inquilino_nome.trim() || !c.locador_nome.trim()) return setErro('Informe o nome da inquilina e do proprietário.')
    if (!c.inicio || !c.fim) return setErro('Informe o início e o fim do contrato.')
    if (c.fim <= c.inicio) return setErro('O fim do contrato precisa ser depois do início.')
    if (!(c.aluguel > 0)) return setErro('O aluguel precisa ser maior que zero.')
    if (c.dia_vencimento < 1 || c.dia_vencimento > 28) return setErro('O dia do vencimento precisa ser de 1 a 28.')
    if (c.taxa_admin_pct < 0 || c.taxa_admin_pct > 100) return setErro('A taxa precisa ser de 0 a 100%.')
    if (c.taxa_a_partir_do_aluguel < 1) return setErro('A taxa precisa começar a partir do 1º aluguel ou depois.')
    const imovelEscolhido = imoveis.find((i) => Number(i.id) === Number(c.imovel_id))
    const resultado = await inserirContrato(c)
    if (typeof resultado === 'string') return setErro(resultado)
    // Só a locação ATIVA deixa o imóvel alugado; aguardando chaves,
    // administração e intermediação não mudam o status do imóvel.
    if (c.tipo === 'locacao' && c.ativo) {
      await supabase.from('imoveis').update({ status: 'alugado' }).eq('id', Number(c.imovel_id))
    }
    await registrarAuditoria('criar', 'contratos', resultado.id, `${rotuloTipoContrato(c.tipo)} — ${c.inquilino_nome.trim()} — ${String(imovelEscolhido?.titulo ?? '')} — ${c.ativo ? 'ativo' : 'aguardando chaves'}${resultado.codigo ? ` — código ${resultado.codigo}` : ''}`)
    limparContrato()
    setMsg(
      c.tipo === 'locacao' && c.ativo
        ? `Contrato de locação cadastrado e ativo! Código do Portal da inquilina: ${resultado.codigo} — anote e entregue a ela. Próximo passo: gerar a cobrança do mês na aba Financeiro.`
        : c.tipo === 'locacao'
          ? 'Contrato de locação cadastrado como "aguardando chaves" (desligado). Ele não gera cobranças nem lembretes até você ligar na entrega das chaves — o interruptor está na lista de contratos.'
          : `Contrato de ${rotuloTipoContrato(c.tipo).toLowerCase()} cadastrado e vinculado ao imóvel. Ele é só documental: não gera cobranças, lembretes nem código de portal.`,
    )
    carregar()
  }

  // Renovação: carrega os dados do contrato anterior no formulário, com o
  // mesmo prazo, começando no dia seguinte ao fim. Confira datas e valor
  // (reajuste pelo IPCA) antes de salvar.
  function prepararRenovacao(c: Row) {
    limparMensagens()
    const inicioAntigo = new Date(String(c.inicio) + 'T00:00:00')
    const fimAntigo = new Date(String(c.fim) + 'T00:00:00')
    const meses = Math.max(
      (fimAntigo.getFullYear() - inicioAntigo.getFullYear()) * 12 + (fimAntigo.getMonth() - inicioAntigo.getMonth()),
      12,
    )
    const novoInicio = somarDias(String(c.fim), 1)
    const novoFim = somarMeses(novoInicio, meses)
    setNovoContrato({
      ...CONTRATO_VAZIO,
      imovel_id: String(c.imovel_id),
      tipo: tipoContrato(c),
      inquilino_nome: String(c.inquilino_nome ?? ''),
      inquilino_email: String(c.inquilino_email ?? ''),
      inquilino_contato: String(c.inquilino_contato ?? ''),
      locador_nome: String(c.locador_nome ?? ''),
      inicio: novoInicio,
      fim: novoFim,
      dia_vencimento: Number(c.dia_vencimento ?? 12),
      aluguel: Number(c.aluguel ?? 0),
      indice: String(c.indice ?? 'ipca'),
      garantia: String(c.garantia ?? 'caucao'),
      caucao_valor: Number(c.caucao_valor ?? 0),
      taxa_admin_pct: Number(c.taxa_admin_pct ?? 10),
      taxa_a_partir_do_aluguel: Number(c.taxa_a_partir_do_aluguel ?? 2),
      lembretes_ativos: Boolean(c.lembretes_ativos),
      observacao: String(c.observacao ?? ''),
    })
    setMsg('Dados do contrato anterior carregados para renovação — confira as datas e o valor (reajuste pelo IPCA) antes de salvar.')
    document.getElementById('form-contrato')?.scrollIntoView({ behavior: 'smooth' })
  }

  // Encerramento (rescisão de 30 dias): o imóvel volta para vago.
  const [encerrando, setEncerrando] = useState<Row | null>(null)
  const [dataSaida, setDataSaida] = useState('')
  function abrirEncerramento(c: Row) {
    limparMensagens()
    setEncerrando(c)
    setDataSaida(somarDias(hojeISO(), 30))
  }
  async function confirmarEncerramento() {
    if (!encerrando) return
    if (!dataSaida) return setErro('Informe a data de saída do imóvel.')
    if (dataSaida < hojeISO()) return setErro('A data de saída não pode ser no passado.')
    const { error } = await supabase.from('contratos').update({ status: 'encerrado', fim: dataSaida }).eq('id', Number(encerrando.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui encerrar o contrato.'))
    // O imóvel só volta para vago quando não há outra LOCAÇÃO ativa;
    // administração e intermediação ativas não seguram o imóvel.
    const outrosAtivos = contratos.some((ct) => Number(ct.imovel_id) === Number(encerrando.imovel_id) && ct.status === 'ativo' && ehLocacao(ct) && Number(ct.id) !== Number(encerrando.id))
    if (!outrosAtivos) {
      await supabase.from('imoveis').update({ status: 'vago' }).eq('id', Number(encerrando.imovel_id))
    }
    await registrarAuditoria('encerrar', 'contratos', Number(encerrando.id), `${String(encerrando.inquilino_nome)} — saída em ${formatarData(dataSaida)}`)
    setMsg(`Contrato encerrado. Saída em ${formatarData(dataSaida)} e o imóvel voltou para vago.`)
    setEncerrando(null)
    carregar()
  }

  // Interruptor Ativo / Aguardando chaves (liga na entrega das chaves).
  // Encerrado não volta por aqui. Ao ativar uma locação sem código, gera
  // o código do portal; o código, uma vez gerado, é preservado. Nada é
  // apagado ao ligar ou desligar (alugueis_recebidos continua).
  async function alternarAtivoContrato(c: Row) {
    if (String(c.status) === 'encerrado') return
    const vaiAtivar = String(c.status) !== 'ativo'
    const tipoRotulo = rotuloTipoContrato(tipoContrato(c)).toLowerCase()
    const confirmado = confirm(
      vaiAtivar
        ? ehLocacao(c)
          ? `Tem certeza que quer ativar o contrato de locação de ${String(c.inquilino_nome)}? Ele passa a gerar cobranças e lembretes, e o código do Portal será criado.`
          : `Tem certeza que quer ativar o contrato de ${tipoRotulo} de ${String(c.inquilino_nome)}?`
        : ehLocacao(c)
          ? `Tem certeza que quer voltar o contrato de locação de ${String(c.inquilino_nome)} para "aguardando chaves"? Ele para de gerar cobranças e lembretes.`
          : `Tem certeza que quer voltar o contrato de ${tipoRotulo} de ${String(c.inquilino_nome)} para "aguardando chaves"?`,
    )
    if (!confirmado) return
    limparMensagens()
    const novoStatus = vaiAtivar ? 'ativo' : 'aguardando_chaves'
    let codigo: string | null = String(c.codigo_portal ?? '') || null
    if (vaiAtivar && ehLocacao(c) && !codigo) {
      codigo = await gerarCodigoPortalUnico()
      if (!codigo) return setErro('Não consegui gerar o código do portal. Tente de novo.')
    }
    const { error } = await supabase.from('contratos').update({ status: novoStatus, codigo_portal: codigo }).eq('id', Number(c.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui mudar o contrato.'))
    if (ehLocacao(c)) {
      if (vaiAtivar) {
        await supabase.from('imoveis').update({ status: 'alugado' }).eq('id', Number(c.imovel_id))
      } else {
        const outraLocacaoAtiva = contratos.some((ct) => Number(ct.imovel_id) === Number(c.imovel_id) && ct.status === 'ativo' && ehLocacao(ct) && Number(ct.id) !== Number(c.id))
        if (!outraLocacaoAtiva) {
          await supabase.from('imoveis').update({ status: 'vago' }).eq('id', Number(c.imovel_id))
        }
      }
    }
    await registrarAuditoria(vaiAtivar ? 'ativar' : 'desativar', 'contratos', Number(c.id), `${rotuloTipoContrato(tipoContrato(c))} — ${String(c.inquilino_nome)} — ${vaiAtivar ? 'ativo' : 'aguardando chaves'}${codigo ? ` — código ${codigo}` : ''}`)
    setMsg(
      vaiAtivar
        ? ehLocacao(c)
          ? `Contrato de locação ativado! Código do Portal da inquilina: ${codigo} — anote e entregue a ela. Agora ele já gera cobranças e lembretes.`
          : `Contrato de ${rotuloTipoContrato(tipoContrato(c)).toLowerCase()} ativado.`
        : 'Contrato voltou para "aguardando chaves". Não gera cobranças nem lembretes até ligar de novo.',
    )
    carregar()
  }

  // Interruptor Ativo / Inativo do imóvel (só marcação na lista: imóvel
  // inativo continua podendo receber contrato).
  async function alternarAtivoImovel(imovelRow: Row) {
    const atual = imovelRow.ativo !== false // linhas antigas contam como ativas
    const confirmado = confirm(
      atual
        ? `Tem certeza que quer desativar o imóvel "${String(imovelRow.titulo)}"? Ele fica marcado como inativo na lista.`
        : `Tem certeza que quer ativar o imóvel "${String(imovelRow.titulo)}"?`,
    )
    if (!confirmado) return
    limparMensagens()
    const { error } = await supabase.from('imoveis').update({ ativo: !atual }).eq('id', Number(imovelRow.id))
    if (error) {
      if (colunaInexistente(error) === 'ativo') {
        return setErro('O interruptor do imóvel precisa da migration 0008 aplicada no Supabase (coluna "ativo").')
      }
      return setErro(erroAmigavel(error, 'Não consegui mudar o imóvel.'))
    }
    await registrarAuditoria(atual ? 'desativar' : 'ativar', 'imoveis', Number(imovelRow.id), `${String(imovelRow.titulo)} — ${atual ? 'inativo' : 'ativo'}`)
    setMsg(`Imóvel ${atual ? 'desativado' : 'ativado'}: ${String(imovelRow.titulo)}.`)
    carregar()
  }

  // Excluir imóvel: só sem contrato vinculado (qualquer status — ativo,
  // aguardando chaves ou encerrado). A trava é conferida aqui na tela e
  // o banco também bloqueia (contratos.imovel_id é on delete restrict).
  // Convites e tarefas da agenda que apontem para o imóvel perdem só o
  // vínculo (on delete set null) — nada é apagado em cascata.
  async function excluirImovel(imovelRow: Row) {
    const titulo = String(imovelRow.titulo)
    const temContrato = contratos.some((ct) => Number(ct.imovel_id) === Number(imovelRow.id))
    if (temContrato) {
      return setErro(`O imóvel "${titulo}" tem contrato vinculado e não pode ser excluído.`)
    }
    if (!confirm(`Excluir o imóvel "${titulo}"? Essa ação não pode ser desfeita.`)) return
    limparMensagens()
    const { error } = await supabase.from('imoveis').delete().eq('id', Number(imovelRow.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui excluir o imóvel.'))
    await registrarAuditoria('excluir', 'imoveis', Number(imovelRow.id), titulo)
    setMsg(`Imóvel excluído: ${titulo}.`)
    carregar()
  }

  // Reajuste anual pelo IPCA (o % vem do IBGE — digite o acumulado do período).
  const [reajusteContratoId, setReajusteContratoId] = useState('')
  const [reajusteIpca, setReajusteIpca] = useState(0)
  const contratoReajuste = contratos.find((c) => String(c.id) === reajusteContratoId)
  const novoAluguelReajuste = contratoReajuste && reajusteIpca > 0
    ? Number((Number(contratoReajuste.aluguel) * (1 + reajusteIpca / 100)).toFixed(2))
    : null
  async function aplicarReajuste(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!contratoReajuste) return setErro('Escolha o contrato para reajustar.')
    if (!(reajusteIpca > 0)) return setErro('Informe o IPCA acumulado do período (em %).')
    const antigo = Number(contratoReajuste.aluguel)
    const novo = Number((antigo * (1 + reajusteIpca / 100)).toFixed(2))
    if (!confirm(`Reajustar o aluguel de ${formatarReais(antigo)} para ${formatarReais(novo)} (IPCA ${reajusteIpca}%)? As próximas cobranças já saem com o valor novo.`)) return
    const { error } = await supabase.from('contratos').update({ aluguel: novo }).eq('id', Number(contratoReajuste.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui aplicar o reajuste.'))
    await supabase.from('imoveis').update({ aluguel: novo }).eq('id', Number(contratoReajuste.imovel_id))
    await registrarAuditoria('reajuste', 'contratos', Number(contratoReajuste.id), `IPCA ${reajusteIpca}%: ${formatarReais(antigo)} → ${formatarReais(novo)}`)
    setMsg(`Reajuste aplicado: aluguel de ${formatarReais(antigo)} para ${formatarReais(novo)}.`)
    setReajusteIpca(0)
    carregar()
  }

  // --- Gerar cobranças do mês: vigência + pró-rata; IPTU só se confirmado ---
  async function gerarCobrancasMes(competencia: string) {
    limparMensagens()
    let geradas = 0
    for (const ct of contratos as Row[]) {
      if (ct.status !== 'ativo') continue
      // Só a locação gera cobranças; administração e intermediação são documentais.
      if (!ehLocacao(ct)) continue
      const imovel = imoveis.find((i) => i.id === ct.imovel_id)
      const r = valorMensalComProrata(Number(ct.aluguel), String(ct.inicio), String(ct.fim), competencia)
      if (r.valor <= 0) continue
      const { error } = await supabase.from('cobrancas').insert({
        contrato_id: ct.id, competencia, tipo: 'aluguel',
        descricao: `Aluguel ${competencia}${r.prorata ? ' (pró-rata)' : ''}`,
        valor: r.valor, vencimento: `${competencia}-${String(ct.dia_vencimento).padStart(2, '0')}`,
      })
      if (!error) geradas++
      // Condomínio: vai junto na cobrança do mês (mesma competência e vencimento),
      // com pró-rata no 1º/último mês igual ao aluguel. Sem condomínio (0), não gera.
      // Para lançar separado, use a cobrança avulsa.
      if (imovel && Number(imovel.condominio) > 0) {
        const rc = valorMensalComProrata(Number(imovel.condominio), String(ct.inicio), String(ct.fim), competencia)
        if (rc.valor > 0) {
          const { error: erroCond } = await supabase.from('cobrancas').insert({
            contrato_id: ct.id, competencia, tipo: 'condominio',
            descricao: `Condomínio ${competencia}${rc.prorata ? ' (pró-rata)' : ''}`,
            valor: rc.valor, vencimento: `${competencia}-${String(ct.dia_vencimento).padStart(2, '0')}`,
          })
          if (!erroCond) geradas++
        }
      }
      // IPTU: só gera se NÃO for parcela a confirmar
      if (imovel && !imovel.iptu_parcela_a_confirmar && Number(imovel.iptu_mensal) > 0) {
        const { error: erroIptu } = await supabase.from('cobrancas').insert({
          contrato_id: ct.id, competencia, tipo: 'iptu', descricao: `IPTU ${competencia}`,
          valor: Number(imovel.iptu_mensal), vencimento: `${competencia}-${String(ct.dia_vencimento).padStart(2, '0')}`,
        })
        if (!erroIptu) geradas++
      }
    }
    await registrarAuditoria('gerar_cobranca', 'cobrancas', undefined, `${competencia}: ${geradas} geradas`)
    if (geradas === 0) {
      setMsg('Nenhuma cobrança nova para este mês — já foram geradas ou nenhum contrato está na vigência.')
    } else {
      setMsg(`${geradas} cobrança(s) gerada(s) para ${competencia}. Confira na lista abaixo.`)
    }
    carregar()
  }

  // --- Baixa: marca a cobrança como paga e conta o aluguel recebido ---
  // (é esse contador que liga a taxa de 10% a partir do 2º aluguel).
  const [baixando, setBaixando] = useState<Row | null>(null)
  const [baixaData, setBaixaData] = useState(hojeISO())
  const [baixaForma, setBaixaForma] = useState('pix')
  async function confirmarBaixa() {
    if (!baixando) return
    limparMensagens()
    const { error } = await supabase.from('cobrancas').update({ status: 'pago', pago_em: baixaData, forma_pagamento: baixaForma }).eq('id', Number(baixando.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui dar baixa na cobrança.'))
    let detalheTaxa = ''
    if (String(baixando.tipo) === 'aluguel') {
      const ct = contratos.find((c) => Number(c.id) === Number(baixando.contrato_id))
      if (ct) {
        const recebidos = Number(ct.alugueis_recebidos ?? 0) + 1
        await supabase.from('contratos').update({ alugueis_recebidos: recebidos }).eq('id', Number(ct.id))
        const aPartir = Number(ct.taxa_a_partir_do_aluguel ?? 2)
        const taxa = taxaAdministracao(Number(ct.aluguel), recebidos, aPartir, Number(ct.taxa_admin_pct ?? 10))
        detalheTaxa = recebidos >= aPartir
          ? ` A taxa de ${formatarReais(taxa.taxa)} é devida pelo locador (10% a partir do ${aPartir}º aluguel recebido).`
          : ` Falta(m) ${aPartir - recebidos} aluguel(is) para a taxa de 10% começar.`
      }
    }
    await registrarAuditoria('baixa', 'cobrancas', Number(baixando.id), `${String(baixando.descricao)} — ${formatarReais(Number(baixando.valor))}`)
    setMsg(`Baixa feita: ${String(baixando.descricao)} — ${formatarReais(Number(baixando.valor))} recebido em ${formatarData(baixaData)}.${detalheTaxa}`)
    setBaixando(null)
    carregar()
  }

  async function cancelarCobranca(c: Row) {
    if (!confirm(`Cancelar a cobrança "${String(c.descricao)}" de ${formatarReais(Number(c.valor))}? Ela não poderá ser cobrada depois.`)) return
    limparMensagens()
    const { error } = await supabase.from('cobrancas').update({ status: 'cancelado' }).eq('id', Number(c.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui cancelar a cobrança.'))
    await registrarAuditoria('cancelar', 'cobrancas', Number(c.id), String(c.descricao))
    setMsg('Cobrança cancelada.')
    carregar()
  }

  // --- WhatsApp semi-automático (sem API) na lista de cobranças ---
  // Copia a mensagem pronta (mesmo modelo dos lembretes) e, depois que o
  // Lucas envia na conversa, registra o envio para não duplicar o e-mail.
  const [whatsPreview, setWhatsPreview] = useState('')
  function dadosWhatsAppCobranca(c: Row) {
    const contrato = contratos.find((ct) => Number(ct.id) === Number(c.contrato_id))
    const imovel = contrato ? imoveis.find((i) => Number(i.id) === Number(contrato.imovel_id)) : undefined
    const pix = boletos
      .filter((b) => Number(b.cobranca_id) === Number(c.id) && String(b.pix_copia_cola ?? '').trim())
      .map((b) => ({ descricao: String(c.descricao ?? 'Cobrança'), valor: Number(c.valor ?? 0), copiaCola: String(b.pix_copia_cola) }))
    return { contrato, imovel, pix }
  }
  async function copiarWhatsAppCobranca(c: Row) {
    limparMensagens()
    const { contrato, imovel, pix } = dadosWhatsAppCobranca(c)
    if (!contrato) return setErro('Não achei o contrato desta cobrança.')
    const texto = montarMensagemWhatsApp({
      inquilino: String(contrato.inquilino_nome ?? ''),
      imovel: String(imovel?.titulo ?? 'Imóvel'),
      valorTotal: Number(c.valor ?? 0),
      vencimento: String(c.vencimento ?? '').slice(0, 10),
      pix,
      codigoPortal: String(contrato.codigo_portal ?? '') || undefined,
      modeloCorpo: String(config?.corpo ?? ''),
      assinatura: String(config?.assinatura ?? ''),
    })
    setWhatsPreview(texto)
    const ok = await copiarParaAreaTransferencia(texto)
    if (ok) setMsg(`Mensagem do WhatsApp copiada para ${String(contrato.inquilino_nome)}. Cole na conversa e envie.`)
    else setErro('Não consegui copiar automaticamente — o texto está abaixo, copie manualmente.')
  }
  async function registrarWhatsAppCobranca(c: Row) {
    limparMensagens()
    const contrato = contratos.find((ct) => Number(ct.id) === Number(c.contrato_id))
    if (!contrato) return setErro('Não achei o contrato desta cobrança.')
    const momento = momentoHoje(String(c.vencimento ?? ''), config, hoje)
    const erro = await registrarEnvioWhatsApp({
      cobrancaId: Number(c.id),
      contratoId: Number(contrato.id),
      destinatario: String(contrato.inquilino_nome ?? ''),
      momento,
    })
    if (erro) return setErro(erro)
    setMsg(`Envio pelo WhatsApp registrado (${ROTULO_MOMENTO[momento]}). O e-mail automático não vai duplicar este lembrete.`)
    carregar()
  }
  /** Já existe envio registrado (e-mail ou WhatsApp) para este grupo de cobranças + momento de hoje? */
  function envioWhatsAppDoGrupo(c: Row): Row | undefined {
    const momento = momentoHoje(String(c.vencimento ?? ''), config, hoje)
    const grupo = cobrancas.filter(
      (x) => Number(x.contrato_id) === Number(c.contrato_id) && String(x.competencia) === String(c.competencia) && String(x.vencimento) === String(c.vencimento),
    )
    return grupo.map((x) => jaEnviado(historicoEnvios, Number(x.id), momento)).find(Boolean)
  }

  // --- Cobrança avulsa (condomínio, IPTU avulso, consumo, outros) ---
  const [avulsa, setAvulsa] = useState({ contrato_id: '', tipo: 'outros', descricao: '', valor: 0, vencimento: hojeISO() })
  async function lancarAvulsa(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!avulsa.contrato_id) return setErro('Escolha o contrato da cobrança avulsa.')
    if (!avulsa.descricao.trim()) return setErro('Descreva a cobrança (ex.: Condomínio de dezembro).')
    if (!(avulsa.valor > 0)) return setErro('O valor precisa ser maior que zero.')
    const { error } = await supabase.from('cobrancas').insert({
      contrato_id: Number(avulsa.contrato_id),
      competencia: avulsa.vencimento.slice(0, 7),
      tipo: avulsa.tipo,
      descricao: avulsa.descricao.trim(),
      valor: avulsa.valor,
      vencimento: avulsa.vencimento,
      status: 'pendente',
    })
    if (error) return setErro(erroAmigavel(error, 'Não consegui lançar a cobrança.'))
    await registrarAuditoria('criar', 'cobrancas', undefined, avulsa.descricao.trim())
    setMsg(`Cobrança avulsa lançada: ${avulsa.descricao.trim()} — ${formatarReais(avulsa.valor)}.`)
    setAvulsa({ contrato_id: '', tipo: 'outros', descricao: '', valor: 0, vencimento: hojeISO() })
    carregar()
  }

  // --- Encargos de atraso: multa 10% + juros 1% a.m. pro-rata + IPCA ---
  const [encargosCobrancaId, setEncargosCobrancaId] = useState('')
  const [encargosIpca, setEncargosIpca] = useState(0)
  const cobrancaEncargos = cobrancas.find((c) => String(c.id) === encargosCobrancaId)
  const calculoEncargos = cobrancaEncargos
    ? encargosAtraso(Number(cobrancaEncargos.valor), String(cobrancaEncargos.vencimento), hojeISO(), encargosIpca)
    : null
  async function lancarEncargos(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!cobrancaEncargos || !calculoEncargos) return setErro('Escolha a cobrança em atraso.')
    if (calculoEncargos.dentroDoPrazo) return setErro('Esta cobrança ainda está no prazo (tolerância de 1 dia) — não há encargos a lançar.')
    const { error } = await supabase.from('cobrancas').insert({
      contrato_id: Number(cobrancaEncargos.contrato_id),
      competencia: String(cobrancaEncargos.competencia),
      tipo: 'outros',
      descricao: `Encargos de atraso — ${String(cobrancaEncargos.descricao)} (multa 10% + juros 1% a.m. pro-rata${encargosIpca > 0 ? ` + IPCA ${encargosIpca}%` : ''})`,
      valor: calculoEncargos.total,
      vencimento: hojeISO(),
      status: 'pendente',
    })
    if (error) return setErro(erroAmigavel(error, 'Não consegui lançar os encargos.'))
    await registrarAuditoria('criar', 'cobrancas', undefined, `Encargos de atraso: ${formatarReais(calculoEncargos.total)}`)
    setMsg(`Encargos lançados: ${calculoEncargos.explicacao}.`)
    setEncargosCobrancaId('')
    setEncargosIpca(0)
    carregar()
  }

  // --- Demonstrativo ao locador (o aluguel é pago direto a ele) ---
  const [demoContratoId, setDemoContratoId] = useState('')
  const [demoCompetencia, setDemoCompetencia] = useState(hojeISO().slice(0, 7))
  const demoContrato = contratos.find((c) => String(c.id) === demoContratoId)
  const demoBruto = demoContrato
    ? cobrancas
      .filter((c) => Number(c.contrato_id) === Number(demoContrato.id) && String(c.competencia) === demoCompetencia && String(c.tipo) === 'aluguel' && ['pago', 'recebido', 'baixado'].includes(String(c.status)))
      .reduce((s, c) => s + Number(c.valor), 0)
    : 0
  const demoTaxa = demoContrato
    ? taxaAdministracao(demoBruto, Number(demoContrato.alugueis_recebidos ?? 0), Number(demoContrato.taxa_a_partir_do_aluguel ?? 2), Number(demoContrato.taxa_admin_pct ?? 10))
    : null
  async function gerarDemonstrativo(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!demoContrato || !demoTaxa) return setErro('Escolha o contrato do demonstrativo.')
    if (!(demoBruto > 0)) return setErro('Não há aluguel pago neste mês para este contrato — nada a demonstrar.')
    if (repasses.some((r) => Number(r.contrato_id) === Number(demoContrato.id) && String(r.competencia) === demoCompetencia)) {
      return setErro('Já existe um demonstrativo deste contrato para este mês.')
    }
    const liquido = Number((demoBruto - demoTaxa.taxa).toFixed(2))
    const { error } = await supabase.from('repasses').insert({
      contrato_id: Number(demoContrato.id),
      competencia: demoCompetencia,
      bruto: demoBruto,
      taxa_pct: Number(demoContrato.taxa_admin_pct ?? 10),
      taxa_valor: demoTaxa.taxa,
      liquido,
      observacao: 'Demonstrativo: o aluguel foi pago direto ao locador; a taxa é devida à administração.',
    })
    if (error) return setErro(erroAmigavel(error, 'Não consegui gerar o demonstrativo.'))
    await registrarAuditoria('criar', 'repasses', undefined, `Demonstrativo ${demoCompetencia}: bruto ${formatarReais(demoBruto)}, taxa ${formatarReais(demoTaxa.taxa)}`)
    setMsg(`Demonstrativo gerado: o locador recebeu ${formatarReais(demoBruto)} e a taxa devida é ${formatarReais(demoTaxa.taxa)}.`)
    carregar()
  }

  async function marcarTaxaRecebida(r: Row) {
    if (!confirm(`Confirmar que a taxa de ${formatarReais(Number(r.taxa_valor))} (${String(r.competencia)}) foi recebida do locador?`)) return
    limparMensagens()
    const { error } = await supabase.from('repasses').update({ pago_em: hojeISO() }).eq('id', Number(r.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui marcar a taxa como recebida.'))
    await registrarAuditoria('baixa', 'repasses', Number(r.id), `Taxa recebida: ${formatarReais(Number(r.taxa_valor))}`)
    setMsg('Taxa marcada como recebida.')
    carregar()
  }

  // --- Gerar Pix: chave validada/normalizada; boleto segue simulado ---
  const [pixForm, setPixForm] = useState({ cobranca_id: '', conta_id: '', beneficiario: '', cidade: 'Jundiai', chave: '', tipo: 'cpf' as TipoChavePix, valor: 0 })
  function escolherCobrancaPix(id: string) {
    const cob = cobrancas.find((c) => String(c.id) === id)
    setPixForm((f) => ({ ...f, cobranca_id: id, valor: cob ? Number(cob.valor) : f.valor }))
  }
  function escolherContaPix(id: string) {
    const conta = contasRecebimento.find((c) => String(c.id) === id)
    if (!conta) return setPixForm((f) => ({ ...f, conta_id: id }))
    setPixForm((f) => ({
      ...f,
      conta_id: id,
      beneficiario: String(conta.titular_nome ?? conta.proprietario_nome ?? f.beneficiario),
      cidade: String(conta.cidade ?? f.cidade),
      chave: String(conta.chave_pix ?? f.chave),
      tipo: String(conta.tipo_chave_pix ?? f.tipo) as TipoChavePix,
    }))
  }
  async function gerarPix(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    try {
      const chave = normalizarChavePix(pixForm.chave, pixForm.tipo)
      const codigo = gerarPixCopiaCola({ chavePix: chave, tipoChave: pixForm.tipo, beneficiario: pixForm.beneficiario, cidade: pixForm.cidade, valor: pixForm.valor })
      const cobPix = cobrancas.find((c) => String(c.id) === pixForm.cobranca_id)
      const contratoPix = cobPix ? contratos.find((c) => Number(c.id) === Number(cobPix.contrato_id)) : undefined
      const { error } = await supabase.from('boletos').insert({
        cobranca_id: pixForm.cobranca_id ? Number(pixForm.cobranca_id) : null,
        conta_id: pixForm.conta_id ? Number(pixForm.conta_id) : null,
        beneficiario: pixForm.beneficiario, pagador_nome: contratoPix ? String(contratoPix.inquilino_nome) : '',
        descricao: cobPix ? String(cobPix.descricao) : null,
        valor: pixForm.valor,
        vencimento: hojeISO(), chave_pix: chave, tipo_chave_pix: pixForm.tipo,
        cidade: pixForm.cidade, pix_copia_cola: codigo, linha_digitavel_simulada: 'BOLETO SIMULADO — NÃO COMPENSA EM BANCO',
      })
      if (error) throw new Error(error.message)
      setQr(await qrCodePix(codigo))
      await registrarAuditoria('gerar_pix', 'boletos', undefined, `R$ ${pixForm.valor.toFixed(2)} para ${pixForm.beneficiario}`)
      setMsg('Pix gerado. Confira o QR Code abaixo e envie à inquilina.')
      setPixForm((f) => ({ ...f, cobranca_id: '', valor: 0 }))
      carregar()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui gerar o Pix. Confira a chave e o valor.'))
    }
  }

  // --- Contas de recebimento (do proprietário, para o Pix) ---
  const [contaForm, setContaForm] = useState({ proprietario_nome: '', rotulo: '', banco: '', agencia: '', conta: '', tipo_conta: 'corrente', titular_nome: '', titular_doc: '', chave_pix: '', tipo_chave_pix: 'cpf' as TipoChavePix, cidade: 'Jundiaí', padrao: false })
  async function salvarConta(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!contaForm.proprietario_nome.trim() || !contaForm.rotulo.trim() || !contaForm.banco.trim() || !contaForm.agencia.trim() || !contaForm.conta.trim() || !contaForm.titular_nome.trim() || !contaForm.titular_doc.trim()) {
      return setErro('Preencha todos os campos da conta (proprietário, rótulo, banco, agência, conta, titular e documento).')
    }
    try {
      const chave = normalizarChavePix(contaForm.chave_pix, contaForm.tipo_chave_pix)
      const { error } = await supabase.from('contas_recebimento').insert({
        proprietario_nome: contaForm.proprietario_nome.trim(),
        rotulo: contaForm.rotulo.trim(),
        banco: contaForm.banco.trim(),
        agencia: contaForm.agencia.trim(),
        conta: contaForm.conta.trim(),
        tipo_conta: contaForm.tipo_conta,
        titular_nome: contaForm.titular_nome.trim(),
        titular_doc: contaForm.titular_doc.trim(),
        chave_pix: chave,
        tipo_chave_pix: contaForm.tipo_chave_pix,
        cidade: contaForm.cidade.trim() || 'Jundiaí',
        padrao: contaForm.padrao,
      })
      if (error) return setErro(erroAmigavel(error, 'Não consegui salvar a conta.'))
      await registrarAuditoria('criar', 'contas_recebimento', undefined, contaForm.rotulo.trim())
      setMsg('Conta de recebimento cadastrada. Ela já aparece para gerar o Pix.')
      setContaForm({ proprietario_nome: '', rotulo: '', banco: '', agencia: '', conta: '', tipo_conta: 'corrente', titular_nome: '', titular_doc: '', chave_pix: '', tipo_chave_pix: 'cpf', cidade: 'Jundiaí', padrao: false })
      carregar()
    } catch (err) {
      setErro(erroAmigavel(err, 'Confira a chave Pix e tente de novo.'))
    }
  }

  // --- Contas de consumo: registro + lançamento como cobrança ---
  const [novaConta, setNovaConta] = useState({ contrato_id: '', tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO() })
  async function registrarContaConsumo(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!novaConta.contrato_id) return setErro('Escolha o contrato da conta de consumo.')
    if (!(novaConta.valor_total > 0)) return setErro('Informe o valor total da conta.')
    const { data: criado, error } = await supabase.from('contas_consumo').insert({
      contrato_id: Number(novaConta.contrato_id),
      tipo: novaConta.tipo,
      concessionaria: novaConta.concessionaria.trim() || null,
      leitura_anterior: novaConta.leitura_anterior || null,
      leitura_atual: novaConta.leitura_atual || null,
      valor_total: novaConta.valor_total,
      competencia: novaConta.vencimento.slice(0, 7),
      vencimento: novaConta.vencimento,
      status: 'pendente',
    }).select('id').single()
    if (error) return setErro(erroAmigavel(error, 'Não consegui registrar a conta de consumo.'))
    await registrarAuditoria('criar', 'contas_consumo', (criado as { id?: number } | null)?.id, `${novaConta.tipo} — ${formatarReais(novaConta.valor_total)}`)
    setMsg('Conta de consumo registrada.')
    setNovaConta({ contrato_id: '', tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO() })
    carregar()
  }

  async function lancarCobrancaConsumo(c: Row) {
    limparMensagens()
    if (!c.valor_total || !(Number(c.valor_total) > 0)) return setErro('Esta conta não tem valor total — informe o valor antes de lançar a cobrança.')
    if (c.cobranca_id) return setErro('Esta conta já virou cobrança.')
    const { data: criada, error } = await supabase.from('cobrancas').insert({
      contrato_id: Number(c.contrato_id),
      competencia: String(c.competencia ?? String(c.vencimento).slice(0, 7)),
      tipo: 'consumo',
      descricao: `Consumo ${String(c.tipo)} — ${String(c.concessionaria ?? '')} ${String(c.competencia ?? '')}`.trim(),
      valor: Number(c.valor_total),
      vencimento: String(c.vencimento),
      status: 'pendente',
    }).select('id').single()
    if (error) return setErro(erroAmigavel(error, 'Não consegui lançar a cobrança de consumo.'))
    await supabase.from('contas_consumo').update({ status: 'rateada', cobranca_id: (criada as { id?: number } | null)?.id ?? null }).eq('id', Number(c.id))
    await registrarAuditoria('criar', 'cobrancas', (criada as { id?: number } | null)?.id, `Consumo ${String(c.tipo)} — ${formatarReais(Number(c.valor_total))}`)
    setMsg('Cobrança de consumo lançada na aba Financeiro.')
    carregar()
  }

  // --- Calculadora proporcional (consumo) ---
  const [calc, setCalc] = useState({ metodo: 'prorata_dias' as const, valorTotal: 0, diasOcupados: 0, diasPeriodo: 30, leituraAnterior: 0, leituraAtual: 0, tarifa: 0, percentual: 100 })
  function calcular() {
    limparMensagens()
    try {
      const r = calc.metodo === 'prorata_dias'
        ? prorataDias(calc.valorTotal, calc.diasOcupados, calc.diasPeriodo)
        : calc.metodo === 'leitura'
          ? porLeitura(calc.leituraAnterior, calc.leituraAtual, calc.tarifa)
          : porRateio(calc.valorTotal, { percentual: calc.percentual })
      setMsg(`${r.explicacao}`)
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui calcular. Confira os números.'))
    }
  }

  // --- Demandas / chamados: registro com protocolo e classificação ---
  const [novaDemanda, setNovaDemanda] = useState({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '', prioridade: 'media', responsavel_lei: '' })
  async function registrarDemanda(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!novaDemanda.contrato_id) return setErro('Escolha o contrato da demanda.')
    if (!novaDemanda.titulo.trim() || !novaDemanda.descricao.trim()) return setErro('Informe o título e a descrição da demanda.')
    let protocolo = ''
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const candidato = `DM-${hojeISO().replaceAll('-', '')}-${gerarCodigoConvite(4)}`
      const { data } = await supabase.from('chamados').select('id').eq('protocolo', candidato).maybeSingle()
      if (!data) { protocolo = candidato; break }
    }
    if (!protocolo) return setErro('Não consegui gerar o protocolo. Tente de novo.')
    const { data: criado, error } = await supabase.from('chamados').insert({
      contrato_id: Number(novaDemanda.contrato_id),
      protocolo,
      tipo: novaDemanda.tipo,
      titulo: novaDemanda.titulo.trim(),
      descricao: novaDemanda.descricao.trim(),
      prioridade: novaDemanda.prioridade,
      status: 'aberto',
      responsavel_lei: novaDemanda.responsavel_lei || null,
    }).select('id').single()
    if (error) return setErro(erroAmigavel(error, 'Não consegui registrar a demanda.'))
    await registrarAuditoria('criar', 'chamados', (criado as { id?: number } | null)?.id, `${protocolo} — ${novaDemanda.titulo.trim()}`)
    setMsg(`Demanda registrada! Protocolo ${protocolo}.${novaDemanda.responsavel_lei ? '' : ' Classifique de quem é a responsabilidade (locador ou inquilino) na aba Chamados.'}`)
    setNovaDemanda({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '', prioridade: 'media', responsavel_lei: '' })
    carregar()
  }

  const [respondendo, setRespondendo] = useState<Row | null>(null)
  const [respostaTexto, setRespostaTexto] = useState('')
  const [respostaStatus, setRespostaStatus] = useState('em_analise')
  const [respostaResponsavel, setRespostaResponsavel] = useState('')
  async function enviarResposta(e: React.FormEvent) {
    e.preventDefault()
    if (!respondendo) return
    limparMensagens()
    if (!respostaTexto.trim()) return setErro('Escreva a resposta ao chamado.')
    const { error: erroMsg } = await supabase.from('chamado_mensagens').insert({
      chamado_id: Number(respondendo.id),
      autor_id: perfil.id,
      autor_nome: perfil.nome,
      mensagem: respostaTexto.trim(),
    })
    if (erroMsg) return setErro(erroAmigavel(erroMsg, 'Não consegui enviar a resposta.'))
    const { error } = await supabase.from('chamados').update({
      status: respostaStatus,
      ...(respostaResponsavel ? { responsavel_lei: respostaResponsavel } : {}),
    }).eq('id', Number(respondendo.id))
    if (error) return setErro(erroAmigavel(error, 'Resposta salva, mas não consegui atualizar o chamado.'))
    await registrarAuditoria('responder', 'chamados', Number(respondendo.id), `${String(respondendo.protocolo)} — ${respostaTexto.trim().slice(0, 80)}`)
    setMsg('Resposta registrada no chamado.')
    setRespondendo(null)
    setRespostaTexto('')
    setRespostaStatus('em_analise')
    setRespostaResponsavel('')
    carregar()
  }

  async function fecharChamado(c: Row) {
    if (!confirm(`Fechar o chamado ${String(c.protocolo)} — ${String(c.titulo)}?`)) return
    limparMensagens()
    const { error } = await supabase.from('chamados').update({ status: 'fechado' }).eq('id', Number(c.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui fechar o chamado.'))
    await registrarAuditoria('fechar', 'chamados', Number(c.id), String(c.protocolo))
    setMsg('Chamado fechado.')
    carregar()
  }

  // --- Convites: Lucas gera o código; a pessoa cria a própria conta ---
  const [novoConvite, setNovoConvite] = useState({ papel: 'inquilino' as Papel, email_permitido: '', nome_sugerido: '', contrato_id: '', imovel_id: '' })
  const [ultimoConvite, setUltimoConvite] = useState<Convite | null>(null)
  async function gerarConvite(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    try {
      const criado = await criarConvite({
        papel: novoConvite.papel,
        email_permitido: novoConvite.email_permitido || null,
        nome_sugerido: novoConvite.nome_sugerido || null,
        contrato_id: novoConvite.contrato_id ? Number(novoConvite.contrato_id) : null,
        imovel_id: novoConvite.imovel_id ? Number(novoConvite.imovel_id) : null,
        criado_por: perfil.id,
      })
      setUltimoConvite(criado)
      copiarTexto(linkConvite(criado.codigo))
      await registrarAuditoria('criar', 'convites', criado.id, `Convite ${criado.codigo} (${criado.papel})`)
      setMsg(`Convite criado: ${criado.codigo} — link copiado. Vale 7 dias, uso único.`)
      carregar()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui gerar o convite. Rode a migration 0002 no Supabase.'))
    }
  }
  async function revogar(id: number) {
    if (!confirm('Revogar este convite? Ele não poderá mais ser usado.')) return
    limparMensagens()
    try {
      await revogarConvite(id)
      setMsg('Convite revogado.')
      carregar()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui revogar o convite.'))
    }
  }

  // --- Acessos: redefinir senha por e-mail e ativar/desativar ---
  async function redefinirSenhaAcesso(a: Row) {
    const email = String(a.email ?? '')
    if (!email) return setErro('Este acesso não tem e-mail cadastrado.')
    if (!confirm(`Enviar e-mail de redefinição de senha para ${email}? A pessoa cria a senha nova pelo link do e-mail.`)) return
    limparMensagens()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/login` })
    if (error) return setErro(erroAmigavel(error, 'Não consegui enviar o e-mail. O envio pode ter batido no limite — tente de novo em alguns minutos.'))
    await registrarAuditoria('redefinir_senha', 'profiles', undefined, email)
    setMsg(`E-mail de redefinição enviado para ${email}. Peça para a pessoa olhar a caixa de entrada e o spam.`)
  }
  async function alternarAtivoAcesso(a: Row) {
    if (String(a.id) === perfil.id) return setErro('Você não pode desativar o próprio acesso.')
    const vaiDesativar = Boolean(a.ativo)
    if (!confirm(vaiDesativar ? `Desativar o acesso de ${String(a.nome)}? A pessoa não entra mais até reativar.` : `Reativar o acesso de ${String(a.nome)}?`)) return
    limparMensagens()
    const { error } = await supabase.from('profiles').update({ ativo: !vaiDesativar }).eq('id', String(a.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui mudar o acesso.'))
    await registrarAuditoria(vaiDesativar ? 'desativar' : 'reativar', 'profiles', undefined, String(a.nome))
    setMsg(vaiDesativar ? `Acesso de ${String(a.nome)} desativado.` : `Acesso de ${String(a.nome)} reativado.`)
    carregar()
  }

  // --- Anexos de contrato (pasta da inquilina, só admin vê) ---
  const [anexos, setAnexos] = useState<AnexoContrato[]>([])
  const [anexosProntos, setAnexosProntos] = useState(false)
  const [anexoTipo, setAnexoTipo] = useState<TipoAnexo>('locacao')
  const [anexoInquilino, setAnexoInquilino] = useState('')
  const [anexoContratoId, setAnexoContratoId] = useState('')
  const [anexoArquivo, setAnexoArquivo] = useState<File | null>(null)
  const [lendoPdf, setLendoPdf] = useState(false)
  const [revisao, setRevisao] = useState<DadosMesclados | null>(null)
  const [revisaoOrigem, setRevisaoOrigem] = useState<{ nome: string; arquivo: File | null; anexo: AnexoContrato | null } | null>(null)

  async function carregarAnexos() {
    try {
      setAnexos(await listarAnexos())
      setAnexosProntos(true)
    } catch {
      setAnexos([])
      setAnexosProntos(false) // tabela ainda não existe (rode a migration 0005)
    }
  }

  /** Lê o PDF no navegador e mostra a revisão. Nada é salvo aqui. */
  async function lerPdf(arquivo: File, nome: string, anexo: AnexoContrato | null) {
    limparMensagens()
    setLendoPdf(true)
    try {
      const { texto, paginas } = await extrairTextoPdf(arquivo)
      if (texto.trim().length < 50) {
        setErro('Não consegui ler o texto deste PDF. Pode ser um PDF escaneado (foto) — nesse caso, digite os dados no formulário.')
        return
      }
      const leitura = interpretarTexto(texto, paginas)
      setRevisao(mesclarLeituras([leitura]))
      setRevisaoOrigem({ nome, arquivo, anexo })
      setMsg(`PDF lido: ${rotuloTipoDocumento(leitura.tipo)} (${paginas} página(s)). Confira a revisão abaixo — nada foi salvo ainda.`)
    } catch {
      setErro('Não consegui ler este PDF. Confira se o arquivo é um PDF válido e tente de novo.')
    } finally {
      setLendoPdf(false)
    }
  }

  async function enviarELerAnexo(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!anexoArquivo) return setErro('Escolha o arquivo PDF do contrato.')
    if (!anexoArquivo.name.toLowerCase().endsWith('.pdf') && anexoArquivo.type !== 'application/pdf') {
      return setErro('O arquivo precisa ser um PDF.')
    }
    if (!anexoInquilino.trim()) return setErro('Informe o nome da inquilina (é a pasta onde o arquivo fica guardado).')
    await lerPdf(anexoArquivo, anexoArquivo.name, null)
  }

  async function lerAnexoSalvo(anexo: AnexoContrato) {
    limparMensagens()
    setLendoPdf(true)
    try {
      const blob = await baixarAnexo(anexo)
      const arquivo = new File([blob], anexo.nome_arquivo, { type: 'application/pdf' })
      const { texto, paginas } = await extrairTextoPdf(arquivo)
      if (texto.trim().length < 50) {
        setErro('Não consegui ler o texto deste PDF. Pode ser um PDF escaneado (foto).')
        return
      }
      const leitura = interpretarTexto(texto, paginas)
      setRevisao(mesclarLeituras([leitura]))
      setRevisaoOrigem({ nome: anexo.nome_arquivo, arquivo, anexo })
      setMsg(`PDF lido: ${rotuloTipoDocumento(leitura.tipo)} (${paginas} página(s)). Confira a revisão — nada foi salvo ainda.`)
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    } finally {
      setLendoPdf(false)
    }
  }

  // --- Cadastro automático a partir da leitura do PDF ---
  /** Compara textos sem acento, maiúsculas e pontuação. */
  function normalizarTexto(s: string): string {
    return s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  }

  /** Procura o imóvel lido entre os já cadastrados: matrícula, endereço
   *  ou título iguais. Se achar, o cadastro automático REUTILIZA o
   *  imóvel em vez de criar outro igual. */
  function encontrarImovelExistente(im: ImovelExtraido): Row | undefined {
    const matricula = String(im.matricula.valor ?? '').replace(/\D/g, '')
    if (matricula) {
      const porMatricula = imoveis.find((i) => String(i.matricula ?? '').replace(/\D/g, '') === matricula)
      if (porMatricula) return porMatricula
    }
    const endereco = normalizarTexto(String(im.endereco.valor ?? ''))
    if (endereco) {
      const porEndereco = imoveis.find((i) => normalizarTexto(String(i.endereco ?? '')) === endereco)
      if (porEndereco) return porEndereco
    }
    const titulo = normalizarTexto(String(im.titulo.valor ?? ''))
    if (titulo) {
      return imoveis.find((i) => normalizarTexto(String(i.titulo ?? '')) === titulo)
    }
    return undefined
  }

  /** Aplica os dados lidos aos formulários de imóvel e de contrato (rascunho).
   *  Se o imóvel já existe, não preenche o formulário de imóvel — vai
   *  direto para a aba Contratos com o imóvel existente já escolhido, para
   *  não criar um imóvel duplicado. Devolve o imóvel existente, se houver. */
  function aplicarRevisao(dados: DadosMesclados): Row | undefined {
    const im = dados.imovel
    const ct = dados.contrato
    const existente = encontrarImovelExistente(im)
    const tipoLido = dados.leituras[0]?.tipo
    if (!existente) {
      setImovel({
        ...IMOVEL_VAZIO,
        titulo: im.titulo.valor ?? '',
        tipo: im.tipo.valor ?? 'apartamento',
        endereco: im.endereco.valor ?? '',
        bairro: im.bairro.valor ?? '',
        cidade: im.cidade.valor ?? 'Jundiaí',
        proprietario_nome: im.proprietario_nome.valor ?? '',
        aluguel: im.aluguel.valor ?? 0,
        condominio: im.condominio.valor ?? 0,
        iptu_mensal: im.iptu_mensal.valor ?? 0,
        area_privativa: im.area_privativa.valor ?? 0,
        vagas_garagem: im.vagas_garagem.valor ?? 0,
        quartos: 0,
        matricula: im.matricula.valor ?? '',
        observacao: `Importado do PDF em ${hojeISO()} — confira antes de salvar.`,
      })
    }
    setNovoContrato({
      ...CONTRATO_VAZIO,
      tipo: tipoLido === 'administracao' || tipoLido === 'intermediacao' ? tipoLido : 'locacao',
      imovel_id: existente ? String(existente.id) : '',
      inquilino_nome: ct.inquilino_nome.valor ?? '',
      inquilino_email: '',
      inquilino_contato: '',
      locador_nome: ct.locador_nome.valor ?? '',
      inicio: ct.inicio.valor ?? '',
      fim: ct.fim.valor ?? '',
      dia_vencimento: ct.dia_vencimento.valor ?? 12,
      aluguel: ct.aluguel.valor ?? 0,
      indice: ct.indice.valor ?? 'ipca',
      garantia: ct.garantia.valor ?? 'caucao',
      caucao_valor: ct.caucao_valor.valor ?? 0,
      taxa_admin_pct: ct.taxa_admin_pct.valor ?? 10,
      taxa_a_partir_do_aluguel: ct.taxa_a_partir_do_aluguel.valor ?? 2,
      lembretes_ativos: false,
      observacao: `Importado do PDF em ${hojeISO()} — confira antes de salvar.`,
    })
    setAba(existente ? 'Contratos' : 'Imóveis')
    return existente
  }

  /** Guarda o anexo (se ainda não foi guardado) e, se pedido, aplica aos formulários. */
  async function salvarAnexoRevisao(aplicar: boolean) {
    if (!revisao || !revisaoOrigem) return
    limparMensagens()
    try {
      let anexo = revisaoOrigem.anexo
      if (!anexo) {
        if (!revisaoOrigem.arquivo) return setErro('O arquivo não está mais disponível. Escolha o PDF de novo.')
        const tipoDetectado = revisao.leituras[0]?.tipo
        const tipoFinal: TipoAnexo =
          tipoDetectado === 'locacao' || tipoDetectado === 'administracao' || tipoDetectado === 'intermediacao'
            ? tipoDetectado
            : anexoTipo
        anexo = await enviarAnexo({
          arquivo: revisaoOrigem.arquivo,
          tipo: tipoFinal,
          inquilino_nome: anexoInquilino.trim() || revisao.contrato.inquilino_nome.valor || 'Sem inquilina',
          contrato_id: anexoContratoId ? Number(anexoContratoId) : null,
        })
        await registrarAuditoria('criar', 'anexos_contrato', anexo.id, `${anexo.nome_arquivo} — ${ROTULO_TIPO_ANEXO[anexo.tipo_documento]}`)
      }
      if (aplicar) {
        const existente = aplicarRevisao(revisao)
        setMsg(
          existente
            ? `Anexo guardado. Imóvel já cadastrado ("${String(existente.titulo)}") — não foi duplicado; o contrato já está com ele escolhido na aba Contratos. Confira e salve.`
            : 'Anexo guardado e dados aplicados aos formulários. Confira e salve o imóvel na aba Imóveis; depois escolha o imóvel no contrato e salve.',
        )
      } else {
        setMsg('Anexo guardado na pasta da inquilina.')
      }
      setRevisao(null)
      setRevisaoOrigem(null)
      setAnexoArquivo(null)
      carregarAnexos()
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    }
  }

  /** Cadastra sozinho a partir da leitura: reutiliza o imóvel se já
   *  existir (nunca duplica), cria o contrato com o tipo detectado e
   *  guarda o anexo vinculado a ele. O contrato nasce DESLIGADO
   *  ("aguardando chaves"). Se faltar dado obrigatório, não inventa:
   *  avisa o que falta e orienta a usar a opção manual. */
  async function cadastrarAutomaticamente() {
    if (!revisao || !revisaoOrigem) return
    const tipoDoc = revisao.leituras[0]?.tipo
    if (tipoDoc !== 'locacao' && tipoDoc !== 'administracao' && tipoDoc !== 'intermediacao') {
      return setErro('Este documento não é um contrato — não dá para cadastrar automaticamente. Use "Salvar só o anexo" ou "Salvar anexo e aplicar aos formulários".')
    }
    limparMensagens()
    const im = revisao.imovel
    const ct = revisao.contrato
    const faltando: string[] = []
    if (!ct.inquilino_nome.valor) faltando.push('nome da inquilina')
    if (!ct.locador_nome.valor) faltando.push('nome do proprietário')
    if (!ct.inicio.valor || !ct.fim.valor) faltando.push('início e fim do contrato')
    if (!(ct.aluguel.valor && ct.aluguel.valor > 0)) faltando.push('valor do aluguel')
    if (faltando.length > 0) {
      return setErro(`Falta(m): ${faltando.join(', ')}. Não dá para cadastrar sozinho — use "Salvar anexo e aplicar aos formulários" e complete à mão. Nada foi salvo.`)
    }
    try {
      // (a) Imóvel: reutilizar se já existe, senão criar.
      const existente = encontrarImovelExistente(im)
      let imovelId: number
      let reutilizou = false
      if (existente) {
        imovelId = Number(existente.id)
        reutilizou = true
      } else {
        if (!im.titulo.valor || !im.endereco.valor) {
          return setErro('Falta o título ou o endereço do imóvel. Não dá para cadastrar sozinho — use "Salvar anexo e aplicar aos formulários" e complete à mão. Nada foi salvo.')
        }
        const tiposImovelValidos = ['apartamento', 'kitnet', 'casa', 'sobrado', 'cobertura', 'comercial', 'galpao', 'terreno']
        const { data: imovelCriado, error: erroImovel } = await supabase.from('imoveis').insert({
          titulo: im.titulo.valor,
          tipo: tiposImovelValidos.includes(String(im.tipo.valor ?? '')) ? String(im.tipo.valor) : 'apartamento',
          endereco: im.endereco.valor,
          bairro: im.bairro.valor || null,
          cidade: im.cidade.valor || 'Jundiaí',
          proprietario_nome: im.proprietario_nome.valor || ct.locador_nome.valor,
          aluguel: im.aluguel.valor ?? ct.aluguel.valor ?? 0,
          condominio: im.condominio.valor ?? 0,
          iptu_mensal: im.iptu_mensal.valor ?? 0,
          iptu_parcela_a_confirmar: true,
          area_privativa: im.area_privativa.valor && im.area_privativa.valor > 0 ? im.area_privativa.valor : null,
          vagas_garagem: im.vagas_garagem.valor ?? 0,
          quartos: null,
          matricula: im.matricula.valor || null,
          observacao: `Criado automaticamente da leitura do PDF em ${hojeISO()} — confira os dados.`,
          status: 'vago',
        }).select('id').single()
        if (erroImovel || !imovelCriado) return setErro(erroAmigavel(erroImovel, 'Não consegui criar o imóvel.'))
        imovelId = Number((imovelCriado as { id?: number }).id)
      }
      // (b) Contrato com o tipo detectado, nascendo desligado.
      const novo: NovoContrato = {
        ...CONTRATO_VAZIO,
        imovel_id: String(imovelId),
        tipo: tipoDoc,
        ativo: false,
        inquilino_nome: ct.inquilino_nome.valor ?? '',
        inquilino_email: '',
        inquilino_contato: '',
        locador_nome: ct.locador_nome.valor ?? '',
        inicio: ct.inicio.valor ?? '',
        fim: ct.fim.valor ?? '',
        dia_vencimento: ct.dia_vencimento.valor ?? 12,
        aluguel: ct.aluguel.valor ?? 0,
        indice: ct.indice.valor ?? 'ipca',
        garantia: ct.garantia.valor ?? 'caucao',
        caucao_valor: ct.caucao_valor.valor ?? 0,
        taxa_admin_pct: ct.taxa_admin_pct.valor ?? 10,
        taxa_a_partir_do_aluguel: ct.taxa_a_partir_do_aluguel.valor ?? 2,
        lembretes_ativos: false,
        observacao: `Criado automaticamente da leitura do PDF em ${hojeISO()} — confira os dados.`,
      }
      const resultado = await inserirContrato(novo)
      if (typeof resultado === 'string') {
        // Se o imóvel foi criado agora e o contrato falhou, ele fica
        // cadastrado; o contrato pode ser criado à mão na aba Contratos.
        return setErro(`${resultado} O imóvel ${reutilizou ? 'já estava cadastrado' : 'foi criado'}; crie o contrato à mão na aba Contratos.`)
      }
      const imovelEscolhido = imoveis.find((i) => Number(i.id) === imovelId)
      await registrarAuditoria('criar', 'contratos', resultado.id, `Automático — ${rotuloTipoContrato(tipoDoc)} — ${ct.inquilino_nome.valor} — ${String(imovelEscolhido?.titulo ?? '')} — aguardando chaves`)
      // (c) Anexo: guardar e vincular ao contrato criado.
      let anexo = revisaoOrigem.anexo
      if (!anexo) {
        if (!revisaoOrigem.arquivo) return setErro('O contrato foi criado, mas o arquivo não está mais disponível para guardar o anexo. Escolha o PDF de novo na aba Anexos.')
        anexo = await enviarAnexo({
          arquivo: revisaoOrigem.arquivo,
          tipo: tipoDoc,
          inquilino_nome: anexoInquilino.trim() || ct.inquilino_nome.valor || 'Sem inquilina',
          contrato_id: resultado.id,
        })
        await registrarAuditoria('criar', 'anexos_contrato', anexo.id, `${anexo.nome_arquivo} — ${ROTULO_TIPO_ANEXO[anexo.tipo_documento]}`)
      } else if (!anexo.contrato_id) {
        await vincularAnexoContrato(anexo.id, resultado.id)
      }
      setRevisao(null)
      setRevisaoOrigem(null)
      setAnexoArquivo(null)
      setMsg(
        `Pronto! ${reutilizou ? `Imóvel "${String(imovelEscolhido?.titulo ?? '')}" reutilizado (sem duplicar)` : 'Imóvel criado'} + contrato de ${rotuloTipoContrato(tipoDoc).toLowerCase()} cadastrado como "aguardando chaves" (desligado) + anexo guardado e vinculado. Ligue o contrato na entrega das chaves, no interruptor da lista de contratos.`,
      )
      carregar()
      carregarAnexos()
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    }
  }

  async function baixarAnexoClick(anexo: AnexoContrato) {
    limparMensagens()
    try {
      const blob = await baixarAnexo(anexo)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = anexo.nome_arquivo
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    }
  }

  async function excluirAnexoClick(anexo: AnexoContrato) {
    if (!confirm(`Excluir o anexo ${anexo.nome_arquivo}? O arquivo sai do armazenamento.`)) return
    limparMensagens()
    try {
      await excluirAnexo(anexo)
      await registrarAuditoria('excluir', 'anexos_contrato', anexo.id, anexo.nome_arquivo)
      setMsg('Anexo excluído.')
      carregarAnexos()
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    }
  }

  // --- Pré-visualização do Portal (ver como a inquilina vê) ---
  const [previewContrato, setPreviewContrato] = useState<Row | null>(null)
  const [previewDados, setPreviewDados] = useState<DadosPortal | null>(null)
  const [previewCarregando, setPreviewCarregando] = useState(false)
  const [previewQr, setPreviewQr] = useState<Record<number, string>>({})

  async function abrirPreview(c: Row) {
    limparMensagens()
    const codigo = String(c.codigo_portal ?? '')
    if (!codigo) return setErro('Este contrato ainda não tem código do portal.')
    setPreviewContrato(c)
    setPreviewDados(null)
    setPreviewQr({})
    setPreviewCarregando(true)
    try {
      const dados = await consultarPortal(codigo)
      if (!dados) {
        setErro('Não consegui abrir a pré-visualização deste contrato.')
        setPreviewContrato(null)
        return
      }
      setPreviewDados(dados)
      await registrarAuditoria('visualizar_portal', 'contratos', Number(c.id), `Pré-visualização do Portal — ${String(c.inquilino_nome)}`)
    } catch {
      setErro('Não consegui abrir a pré-visualização. Verifique a internet e tente de novo.')
      setPreviewContrato(null)
    } finally {
      setPreviewCarregando(false)
    }
  }

  async function mostrarQrPreview(boleto: BoletoPortal) {
    if (!boleto.pix_copia_cola) return
    const url = await qrCodePix(boleto.pix_copia_cola)
    setPreviewQr((q) => ({ ...q, [boleto.id]: url }))
  }

  // --- Pré-visualização da área do locador (ver como o proprietário vê) ---
  // Mesmo padrão da prévia da inquilina: só leitura, sessão continua sendo
  // a do admin, e a visualização é registrada na auditoria. O locador_id
  // só é preenchido quando o proprietário aceita o convite (migration
  // 0002); enquanto ele não vincula a conta, a prévia mostra só este
  // contrato — que é o que ele vai ver quando vincular — e avisa isso.
  type DadosPreviewLocador = {
    imoveis: Row[]
    contratos: Row[]
    repasses: Row[]
    chamados: Row[]
    locadorVinculado: boolean
  }
  const [previewLocadorContrato, setPreviewLocadorContrato] = useState<Row | null>(null)
  const [previewLocadorDados, setPreviewLocadorDados] = useState<DadosPreviewLocador | null>(null)
  const [previewLocadorCarregando, setPreviewLocadorCarregando] = useState(false)

  async function abrirPreviewLocador(c: Row) {
    limparMensagens()
    setPreviewLocadorContrato(c)
    setPreviewLocadorDados(null)
    setPreviewLocadorCarregando(true)
    try {
      const locadorId = String(c.locador_id ?? '').trim()
      let imoveis: Row[] = []
      let contratos: Row[] = []
      if (locadorId) {
        const { data: im } = await supabase.from('imoveis').select('*').eq('proprietario_id', locadorId)
        imoveis = (im ?? []) as Row[]
        const { data: ct } = await supabase.from('contratos').select('*').eq('locador_id', locadorId)
        contratos = (ct ?? []) as Row[]
      } else {
        const { data: im } = await supabase.from('imoveis').select('*').eq('id', Number(c.imovel_id))
        imoveis = (im ?? []) as Row[]
        contratos = [c]
      }
      const ids = contratos.map((ct) => Number(ct.id))
      let repasses: Row[] = []
      let chamados: Row[] = []
      if (ids.length) {
        const { data: rp } = await supabase.from('repasses').select('*').in('contrato_id', ids)
        repasses = (rp ?? []) as Row[]
        const { data: ch } = await supabase.from('chamados').select('*').in('contrato_id', ids)
        chamados = (ch ?? []) as Row[]
      }
      setPreviewLocadorDados({ imoveis, contratos, repasses, chamados, locadorVinculado: Boolean(locadorId) })
      await registrarAuditoria('visualizar_locador', 'contratos', Number(c.id), `Pré-visualização da área do locador — ${String(c.locador_nome)}`)
    } catch {
      setErro('Não consegui abrir a pré-visualização. Verifique a internet e tente de novo.')
      setPreviewLocadorContrato(null)
    } finally {
      setPreviewLocadorCarregando(false)
    }
  }

  // --- Lembretes: ajustes (o envio automático em si depende da rotina do servidor) ---
  const [configForm, setConfigForm] = useState({
    dias_antes: 5, enviar_no_dia: true, dias_depois: 1,
    assunto: 'Lembrete de pagamento — aluguel',
    corpo: 'Olá {{inquilino}}, o aluguel de {{imovel}} no valor de R$ {{valor}} vence em {{vencimento}}. Pix copia e cola: {{pix}}',
    assinatura: 'Lucas Imóveis X — Administração de Locações',
  })
  const [configFormInit, setConfigFormInit] = useState(false)
  useEffect(() => {
    if (config && !configFormInit) {
      setConfigForm({
        dias_antes: Number(config.dias_antes ?? 5),
        enviar_no_dia: Boolean(config.enviar_no_dia ?? true),
        dias_depois: Number(config.dias_depois ?? 1),
        assunto: String(config.assunto ?? ''),
        corpo: String(config.corpo ?? ''),
        assinatura: String(config.assinatura ?? ''),
      })
      setConfigFormInit(true)
    }
  }, [config, configFormInit])
  async function salvarConfigLembretes(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    const dados = {
      dias_antes: configForm.dias_antes,
      enviar_no_dia: configForm.enviar_no_dia,
      dias_depois: configForm.dias_depois,
      assunto: configForm.assunto.trim(),
      corpo: configForm.corpo.trim(),
      assinatura: configForm.assinatura.trim(),
    }
    const { error } = config?.id
      ? await supabase.from('config_lembretes').update(dados).eq('id', Number(config.id))
      : await supabase.from('config_lembretes').insert(dados)
    if (error) return setErro(erroAmigavel(error, 'Não consegui salvar os ajustes de lembrete.'))
    await registrarAuditoria('configurar', 'config_lembretes', undefined, 'Ajustes de lembrete')
    setMsg(config?.geral_ativo
      ? 'Ajustes de lembrete salvos. O envio automático está LIGADO e passa a usar estes ajustes a partir de amanhã às 09:00.'
      : 'Ajustes de lembrete salvos. O envio automático continua DESLIGADO — ligue o interruptor acima quando quiser começar a enviar.')
    carregar()
  }

  // --- Lembretes: envio de verdade (Edge Function enviar-lembretes) ---
  const [previewCobrancaId, setPreviewCobrancaId] = useState('')
  const [lembreteQr, setLembreteQr] = useState('')
  const [enviandoTeste, setEnviandoTeste] = useState(false)
  const [enviandoManual, setEnviandoManual] = useState(false)
  const [alternandoGeral, setAlternandoGeral] = useState(false)

  // Contratos com lembretes ligados mas sem e-mail: o lembrete fica
  // como "ignorado" no histórico — avisar antes, não depois. Só locação
  // tem lembrete; administração e intermediação não entram aqui.
  const contratosSemEmail = contratos.filter(
    (c) => ehLocacao(c) && c.lembretes_ativos === true && !String(c.inquilino_email ?? '').trim(),
  )

  // Prévia: uma cobrança pendente real; sem nenhuma, dados de exemplo.
  const cobrancasPendentes = cobrancas
    .filter((c) => c.status === 'pendente')
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
  const previewCobranca = cobrancasPendentes.find((c) => String(c.id) === previewCobrancaId)
    ?? cobrancasPendentes[0]
  const lembreteContrato = previewCobranca
    ? contratos.find((c) => Number(c.id) === Number(previewCobranca.contrato_id))
    : undefined
  const lembreteImovel = lembreteContrato
    ? imoveis.find((i) => Number(i.id) === Number(lembreteContrato.imovel_id))
    : undefined
  const previewItens = previewCobranca
    ? cobrancas.filter((c) =>
      Number(c.contrato_id) === Number(previewCobranca.contrato_id)
      && String(c.competencia) === String(previewCobranca.competencia)
      && c.status !== 'cancelado')
    : []
  const previewTotal = previewItens
    .filter((c) => c.status !== 'pago')
    .reduce((s, c) => s + Number(c.valor), 0)
  const previewBoleto = previewCobranca
    ? boletos.find((b) => Number(b.cobranca_id) === Number(previewCobranca.id) && b.pix_copia_cola)
      ?? boletos.find((b) => previewItens.some((i) => Number(i.id) === Number(b.cobranca_id)) && b.pix_copia_cola)
    : undefined
  const previewPix = previewBoleto ? String(previewBoleto.pix_copia_cola ?? '') || null : null

  useEffect(() => {
    let vivo = true
    if (!previewPix) { setLembreteQr(''); return }
    qrCodePix(previewPix)
      .then((u) => { if (vivo) setLembreteQr(u) })
      .catch(() => { if (vivo) setLembreteQr('') })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewPix])

  const previewExemplo = !previewCobranca
  const vencExemplo = somarDias(hojeISO(), 5)
  const dadosPreview: DadosEmailPreview = previewCobranca
    ? {
      inquilino: String(lembreteContrato?.inquilino_nome ?? 'Inquilino(a)'),
      imovel: String(lembreteImovel?.titulo ?? 'Imóvel'),
      competencia: String(previewCobranca.competencia),
      vencimento: String(previewCobranca.vencimento),
      itens: previewItens.map((c) => ({
        tipo: String(c.tipo), descricao: String(c.descricao),
        valor: Number(c.valor), status: String(c.status),
      })),
      totalAPagar: previewTotal,
      pix: previewPix,
      qrDataUrl: lembreteQr || null,
      codigoPortal: lembreteContrato ? String(lembreteContrato.codigo_portal ?? '') || null : null,
    }
    : {
      inquilino: 'Maria da Silva (exemplo)',
      imovel: 'Ap. 307 — Residencial Algodoeiro (exemplo)',
      competencia: '2027-01',
      vencimento: vencExemplo,
      itens: [
        { tipo: 'aluguel', descricao: 'Aluguel mensal', valor: 1820, status: 'pendente' },
        { tipo: 'condominio', descricao: 'Condomínio ordinário', valor: 420, status: 'pendente' },
      ],
      totalAPagar: 2240,
      pix: null,
      qrDataUrl: null,
      codigoPortal: 'ABC123',
    }
  const emailPreview = montarEmailPreview(
    { assunto: configForm.assunto, corpo: configForm.corpo, assinatura: configForm.assinatura },
    dadosPreview,
  )

  async function alternarGeral() {
    limparMensagens()
    setAlternandoGeral(true)
    try {
      const ligar = !(config?.geral_ativo === true)
      if (config?.id) {
        const { error } = await supabase.from('config_lembretes')
          .update({ geral_ativo: ligar }).eq('id', Number(config.id))
        if (error) throw error
      } else {
        const { error } = await supabase.from('config_lembretes').insert({
          geral_ativo: ligar,
          dias_antes: configForm.dias_antes,
          enviar_no_dia: configForm.enviar_no_dia,
          dias_depois: configForm.dias_depois,
          assunto: configForm.assunto.trim(),
          corpo: configForm.corpo.trim(),
          assinatura: configForm.assinatura.trim(),
        })
        if (error) throw error
      }
      await registrarAuditoria('configurar', 'config_lembretes', undefined,
        ligar ? 'Envio automático geral LIGADO' : 'Envio automático geral DESLIGADO')
      setMsg(ligar
        ? 'Envio automático geral LIGADO. Os lembretes passam a sair todo dia às 09:00 para os contratos com lembretes ligados e e-mail cadastrado.'
        : 'Envio automático geral DESLIGADO. Nada mais é enviado sozinho.')
      await carregar()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui mudar o envio geral.'))
    } finally {
      setAlternandoGeral(false)
    }
  }

  /** Erro que a própria função devolveu (ex.: falta a senha de app). */
  async function mensagemErroFuncao(err: unknown): Promise<string | null> {
    const ctx = (err as { context?: unknown })?.context
    if (ctx && typeof ctx === 'object' && 'json' in ctx
      && typeof (ctx as { json: unknown }).json === 'function') {
      try {
        const corpo = await (ctx as Response).json() as { erro?: unknown }
        if (typeof corpo?.erro === 'string' && corpo.erro) return corpo.erro
      } catch { return null }
    }
    return null
  }

  function erroFuncaoNaoPublicada(err: unknown): string {
    const m = textoErro(err)
    if (/not found|404|Failed to fetch|NetworkError|network/i.test(m)) {
      return 'A função de envio ainda não foi publicada no Supabase. Publique a Edge Function enviar-lembretes (veja README, seção Lembretes) e tente de novo.'
    }
    return erroAmigavel(err, 'Não consegui falar com a função de envio.')
  }

  async function enviarTeste() {
    limparMensagens()
    setEnviandoTeste(true)
    try {
      const { data, error } = await supabase.functions.invoke('enviar-lembretes', {
        body: {
          teste: true,
          destinatario: 'adm.lucasimoveisx@gmail.com',
          cobranca_id: previewCobranca ? Number(previewCobranca.id) : undefined,
        },
      })
      if (error) throw error
      const r = data as { ok?: boolean; erro?: string; para?: string } | null
      if (!r?.ok) throw new Error(r?.erro ?? 'A função respondeu sem confirmar o envio.')
      setMsg(`E-mail de teste enviado para ${r.para ?? 'adm.lucasimoveisx@gmail.com'}. Confira a caixa de entrada (e o spam).`)
      await registrarAuditoria('enviar_lembrete', 'envios_lembrete', undefined, 'E-mail de teste')
      await carregar()
    } catch (err) {
      setErro((await mensagemErroFuncao(err)) ?? erroFuncaoNaoPublicada(err))
    } finally {
      setEnviandoTeste(false)
    }
  }

  async function enviarManual() {
    limparMensagens()
    if (!config?.geral_ativo) {
      setErro('O envio geral está desligado. Ligue o interruptor acima para enviar os lembretes de hoje.')
      return
    }
    setEnviandoManual(true)
    try {
      const { data, error } = await supabase.functions.invoke('enviar-lembretes', {
        body: { manual: true },
      })
      if (error) throw error
      const r = data as {
        ok?: boolean; erro?: string; enviados?: number; erros?: number;
        ignorados?: number; motivo?: string;
      } | null
      if (!r?.ok) throw new Error(r?.erro ?? 'A função respondeu sem confirmar.')
      if (r.motivo) setMsg(`Nada enviado: ${r.motivo}`)
      else {
        setMsg(`Lembretes de hoje: ${r.enviados ?? 0} enviado(s), ${r.erros ?? 0} com erro, ${r.ignorados ?? 0} ignorado(s). Confira o histórico abaixo.`)
      }
      await registrarAuditoria('enviar_lembrete', 'envios_lembrete', undefined, 'Envio manual dos lembretes de hoje')
      await carregar()
    } catch (err) {
      setErro((await mensagemErroFuncao(err)) ?? erroFuncaoNaoPublicada(err))
    } finally {
      setEnviandoManual(false)
    }
  }

  async function exportar() {
    limparMensagens()
    try {
      const b = await exportarBackup()
      baixarJson(`backup-admin-${hojeISO()}.json`, b)
      await registrarAuditoria('exportar_backup')
      setMsg('Backup exportado (JSON com checksum SHA-256).')
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui exportar o backup.'))
    }
  }
  async function restaurar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f || !perfil.responsavel) return setErro('Só o responsável restaura backup.')
    if (!confirm('Restaurar substitui todos os dados atuais. Confirmar?')) return
    limparMensagens()
    try {
      const arquivo = JSON.parse(await f.text()) as BackupFile
      await validarBackup(arquivo)
      setMsg('Backup válido (checksum confere). Restauração completa exige service_role — veja README, seção Backup.')
    } catch (err) {
      setErro(erroAmigavel(err, 'Arquivo de backup inválido ou corrompido. Nada foi restaurado.'))
    }
  }

  const totalReceber = cobrancas.filter((c) => c.status === 'pendente').reduce((s, c) => s + Number(c.valor), 0)
  const totalRecebido = cobrancas
    .filter((c) => ['pago', 'recebido', 'baixado'].includes(String(c.status)))
    .reduce((s, c) => s + Number(c.valor), 0)
  const contratosAtivos = contratos.filter((c) => c.status === 'ativo')
  // Só a locação entra em cobrança, taxa, reajuste, demonstrativo,
  // demandas e consumo. Administração e intermediação são documentais.
  const contratosLocacaoAtivos = contratosAtivos.filter(ehLocacao)
  // Na revisão da leitura: o imóvel lido já existe? Mostra antes dos botões.
  const imovelExistenteRevisao = revisao ? encontrarImovelExistente(revisao.imovel) : undefined
  // Taxa do mês: 10% só dos contratos que já receberam o 2º aluguel (regra por contrato).
  const taxaMes = contratosLocacaoAtivos.reduce(
    (s, c) => s + taxaAdministracao(Number(c.aluguel), Number(c.alugueis_recebidos ?? 0), Number(c.taxa_a_partir_do_aluguel ?? 2), Number(c.taxa_admin_pct ?? 10)).taxa,
    0,
  )
  const chamadosAbertos = chamados.filter((c) => ['aberto', 'em_analise', 'em análise'].includes(String(c.status)))
  const consumoPendente = consumo.filter((c) => c.status === 'pendente')
  const hoje = hojeISO()
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  // --- Agenda: eventos automáticos + tarefas manuais (60 dias atrás a
  // 180 dias à frente). "Feito/ignorado" some das pendentes; "adiado"
  // muda a data; categorias desligadas somem da lista (nada é apagado).
  const eventosAgendaBrutos = [
    ...gerarEventosAutomaticos(
      { imoveis, contratos, cobrancas, chamados, boletos, seguros, configLembretes: config },
      somarDias(hoje, -60),
      somarDias(hoje, 180),
    ),
    ...tarefasAgenda.map((t) => tarefaParaEvento(t, imoveis, contratos)),
  ].sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo))
  const tarefasAgendaConcluidas = new Set(tarefasAgenda.filter((t) => t.concluida).map((t) => Number(t.id)))
  const eventosAgendaAposEstado = aplicarEstado(eventosAgendaBrutos, conclusoesAgenda, tarefasAgendaConcluidas)
  const idsAgendaAposEstado = new Set(eventosAgendaAposEstado.map((e) => e.id))
  const eventosAgendaResolvidos = eventosAgendaBrutos.filter((e) => !idsAgendaAposEstado.has(e.id))
  const categoriasAgendaDesligadas = (agendaConfig?.categorias_desligadas as string[] | null) ?? []
  const eventosAgendaPendentes = filtrarCategorias(eventosAgendaAposEstado, categoriasAgendaDesligadas)
  const agendaHoje = eventosAgendaPendentes.filter((e) => e.data === hoje).length
  const agendaAtrasadas = eventosAgendaPendentes.filter((e) => e.data < hoje).length
  // Contador nas abas (só aparece quando há algo pendente).
  const contagemAbas: Record<string, number> = {
    Agenda: agendaAtrasadas,
    Financeiro: cobrancasPendentes.length,
    Chamados: chamadosAbertos.length,
    'Notificações': naoLidas,
  }
  const proximosVencimentos = cobrancas
    .filter((c) => c.status === 'pendente')
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
    .slice(0, 5)
  const inadimplencia = cobrancas.filter((c) => c.status === 'pendente' && String(c.vencimento) < hoje)
  // Cartões de resumo da página principal (versão leve por setor).
  const alugueisMes = contratosLocacaoAtivos.reduce((s, c) => s + Number(c.aluguel ?? 0), 0)
  const vencimentosFuturos = cobrancas
    .filter((c) => c.status === 'pendente' && String(c.vencimento) >= hoje)
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
  const em90Dias = somarDias(hoje, 90)
  const contratosVencendo = contratos.filter(
    (c) => ehLocacao(c) && String(c.fim) >= hoje && String(c.fim) <= em90Dias,
  )
  // Previsto × Recebido por competência (últimas 6 com dados) — só mostra o gráfico com dados.
  const competencias = [...new Set(cobrancas.map((c) => String(c.competencia)))].sort().slice(-6)
  const grafico = competencias.map((comp) => ({
    comp,
    previsto: cobrancas.filter((c) => String(c.competencia) === comp).reduce((s, c) => s + Number(c.valor), 0),
    recebido: cobrancas
      .filter((c) => String(c.competencia) === comp && ['pago', 'recebido', 'baixado'].includes(String(c.status)))
      .reduce((s, c) => s + Number(c.valor), 0),
  }))
  const maxGrafico = Math.max(1, ...grafico.flatMap((g) => [g.previsto, g.recebido]))

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {perfil.nome} ({perfil.papel}{perfil.responsavel ? ' • responsável' : ''})</p>
          <nav className="app-nav" aria-label="Seções principais">
            {ABAS_PRIMARIAS.map((a) => (
              <button key={a} onClick={() => setAba(a)} className={`tab${aba === a ? ' tab-active' : ''}`} aria-current={aba === a ? 'page' : undefined}>
                <span className="tab-full">{a}</span>
                <span className="tab-short">{ROTULO_CURTO[a] ?? a.split(' ')[0]}</span>
                {contagemAbas[a] > 0 && <span className={`tab-cont${a === 'Agenda' ? ' tab-cont-alerta' : ''}`}>{contagemAbas[a]}</span>}
              </button>
            ))}
          </nav>
          <nav className="app-nav-sec" aria-label="Outras seções">
            {ABAS.filter((a) => !ABAS_PRIMARIAS.includes(a)).map((a) => (
              <button key={a} onClick={() => setAba(a)} className={`tab tab-sec${aba === a ? ' tab-active' : ''}`} aria-current={aba === a ? 'page' : undefined}>
                <span className="tab-full">{a}</span>
                <span className="tab-short">{ROTULO_CURTO[a] ?? a.split(' ')[0]}</span>
                {contagemAbas[a] > 0 && <span className="tab-cont">{contagemAbas[a]}</span>}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <a href="/portal" className="btn btn-ghost"><span className="tab-full">Portal do inquilino</span><span className="tab-short">Portal</span></a>
            <button className="btn-ghost" onClick={onSair}>Sair</button>
          </div>
        </div>
      </header>
      <main className="container">
      {msg && <p className="msg">{msg}</p>}
      {erro && <p className="erro-box">{erro}</p>}

      {carregandoInicial ? (
        <p className="carregando">Carregando seus dados…</p>
      ) : (
      <>
      {aba === 'Visão Geral' && (
        <div>
          <h2 className="page-title">Mês de {mesNome}</h2>
          {imoveis.length > 0 && contratos.length === 0 && (
            <p className="proximo-passo">Próximo passo: cadastre o contrato do imóvel na aba Contratos.</p>
          )}
          {contratosLocacaoAtivos.length > 0 && cobrancas.filter((c) => c.status === 'pendente').length === 0 && (
            <p className="proximo-passo">Próximo passo: gere as cobranças do mês na aba Financeiro.</p>
          )}
          {cobrancas.some((c) => c.status === 'pendente') && (
            <p className="proximo-passo">Próximo passo: gere o Pix da cobrança na aba Boletos & Pix e envie à inquilina.</p>
          )}
          <div className="kpi-grid">
            <div className="kpi"><p className="kpi-label">Aluguéis do mês</p><p className="kpi-value">{formatarReais(alugueisMes)}</p><p className="kpi-sub">{contratosLocacaoAtivos.length} contrato(s) de locação ativo(s)</p></div>
            <div className="kpi"><p className="kpi-label">A receber</p><p className="kpi-value">{formatarReais(totalReceber)}</p><p className="kpi-sub">{cobrancas.filter((c) => c.status === 'pendente').length} cobrança(s) pendente(s)</p></div>
            <div className="kpi"><p className="kpi-label">Chamados abertos</p><p className="kpi-value">{chamadosAbertos.length}</p><p className="kpi-sub">Aguardando andamento</p></div>
            <div className="kpi"><p className="kpi-label">Próximos vencimentos</p><p className="kpi-value">{vencimentosFuturos.length}</p><p className="kpi-sub">{vencimentosFuturos.length > 0 ? `Próximo em ${formatarData(vencimentosFuturos[0].vencimento)}` : 'Nenhum vencimento próximo'}</p></div>
          </div>
          <section className="card hoje-card">
            <h3>Hoje na agenda</h3>
            <p>{agendaHoje} compromisso(s) hoje • {agendaAtrasadas} atrasado(s)</p>
            <p><button type="button" className="btn-sm btn-gold" onClick={() => setAba('Agenda')}>Abrir agenda</button></p>
          </section>
          {SETORES.map((setor) => (
            <section key={setor.titulo} className="setor" aria-label={`Setor ${setor.titulo}`}>
              <h3 className="setor-titulo">{setor.titulo}</h3>
              <div className="setor-grid">
                {setor.itens.map((item) => (
                  <button key={item.aba} type="button" className="setor-card" onClick={() => setAba(item.aba)}>
                    <span className={`setor-icone setor-cor-${item.cor}`} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={item.icone} /></svg>
                    </span>
                    <span className="setor-texto">
                      <span className="setor-nome">{item.titulo}{contagemAbas[item.aba] > 0 && <span className={`setor-cont${item.aba === 'Agenda' ? ' setor-cont-alerta' : ''}`}>{contagemAbas[item.aba]}</span>}</span>
                      <span className="setor-descricao">{item.descricao}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          <div className="mini-grid">
            <div className="mini-stat"><p className="mini-value">{formatarReais(totalRecebido)}</p><p className="mini-label">Recebido (cobranças pagas / baixadas)</p></div>
            <div className="mini-stat"><p className="mini-value">{formatarReais(taxaMes)}</p><p className="mini-label">Sua taxa do mês (só a partir do 2º aluguel)</p></div>
            <div className="mini-stat"><p className="mini-value">{imoveis.length}</p><p className="mini-label">Imóveis ({imoveis.filter((i) => i.status === 'alugado').length} alugado(s))</p></div>
            <div className="mini-stat"><p className="mini-value">{contratosAtivos.length}</p><p className="mini-label">Contratos ativos</p></div>
            <div className="mini-stat"><p className="mini-value">{chamadosAbertos.length}</p><p className="mini-label">Chamados abertos</p></div>
            <div className="mini-stat"><p className="mini-value">{consumoPendente.length}</p><p className="mini-label">Contas de consumo pendentes</p></div>
            <div className="mini-stat"><p className="mini-value">{cobrancas.filter((c) => c.status === 'pendente').length}</p><p className="mini-label">Cobranças pendentes</p></div>
            <div className="mini-stat"><p className="mini-value">{boletos.filter((b) => b.status === 'ativo').length}</p><p className="mini-label">Boletos / Pix ativos</p></div>
          </div>
          {grafico.length > 0 && (
            <section>
              <h3>Previsto × Recebido</h3>
              <div className="chart">
                {grafico.map((g) => (
                  <div key={g.comp} className="chart-col">
                    <div className="chart-bars">
                      <div className="bar" style={{ height: `${Math.max(4, (g.previsto / maxGrafico) * 100)}%` }} title={`Previsto ${formatarReais(g.previsto)}`} />
                      <div className="bar recebido" style={{ height: `${Math.max(4, (g.recebido / maxGrafico) * 100)}%` }} title={`Recebido ${formatarReais(g.recebido)}`} />
                    </div>
                    <span className="bar-label">{g.comp.slice(5)}<br />{formatarReais(g.previsto)} / {formatarReais(g.recebido)}</span>
                  </div>
                ))}
              </div>
              <p className="muted">Dourado = previsto • Verde escuro = recebido</p>
            </section>
          )}
          <div className="sections-grid">
            <section>
              <h3>Próximos vencimentos</h3>
              {proximosVencimentos.length === 0 ? <p className="muted">Nenhum vencimento próximo.</p> : (
                <ul className="section-list">
                  {proximosVencimentos.map((c) => <li key={c.id as number}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — vence {formatarData(c.vencimento)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Inadimplência</h3>
              {inadimplencia.length === 0 ? <p className="muted">Nenhuma cobrança vencida.</p> : (
                <ul className="section-list">
                  {inadimplencia.map((c) => <li key={c.id as number}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — venceu {formatarData(c.vencimento)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Contratos vencendo em até 90 dias</h3>
              {contratosVencendo.length === 0 ? <p className="muted">Nenhum contrato vencendo em até 90 dias.</p> : (
                <ul className="section-list">
                  {contratosVencendo.map((c) => <li key={c.id as number}>{String(c.inquilino_nome)} — termina em {formatarData(c.fim)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Demandas abertas</h3>
              {chamadosAbertos.length === 0 ? <p className="muted">Nenhuma demanda aberta.</p> : (
                <ul className="section-list">
                  {chamadosAbertos.slice(0, 5).map((c) => <li key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — <StatusBadge valor={String(c.status)} rotulo={ROTULO_STATUS[String(c.status)] ?? String(c.status)} /></li>)}
                </ul>
              )}
              <p className="muted">Taxa de administração: 10% — só a partir do 2º aluguel recebido (configurável por contrato). Exemplo — taxa: {taxaAdministracao(1000, 1).explicacao} | {taxaAdministracao(1000, 2).explicacao}</p>
            </section>
          </div>
        </div>
      )}

      {aba === 'Agenda' && (
        <Agenda
          perfil={perfil}
          eventos={eventosAgendaPendentes}
          resolvidos={eventosAgendaResolvidos}
          tarefas={tarefasAgenda}
          contratos={contratos}
          agendaPronta={agendaPronta}
          agendaConfig={agendaConfig}
          categoriasDesligadas={categoriasAgendaDesligadas}
          configLembretes={config}
          historicoEnvios={historicoEnvios}
          onRecarregar={() => void carregar()}
          onIrParaAba={(a) => setAba(a as (typeof ABAS)[number])}
        />
      )}

      {aba === 'Imóveis' && (
        <section>
          <h2 className="page-title">Imóveis</h2>
          <p className="muted">Cadastre cada imóvel com o tipo certo — apartamento, casa, galpão, terreno… Depois do imóvel, o próximo passo é o contrato, na aba Contratos.</p>
          <Tabela linhas={imoveis} colunas={['id', 'titulo', 'tipo', 'endereco', 'proprietario_nome', 'aluguel', 'condominio', 'iptu_mensal', 'area_privativa', 'ativo', 'status']} vazio="Nenhum imóvel cadastrado. Use o formulário abaixo para cadastrar o primeiro."
            acoes={(i) => (
              <>
                <label className="check" title={i.ativo !== false ? 'Desligar: o imóvel fica marcado como inativo' : 'Ligar: o imóvel volta a ativo'}>
                  <input type="checkbox" checked={i.ativo !== false} onChange={() => void alternarAtivoImovel(i)} /> Ativo
                </label>
                <button className="btn-sm btn-danger" onClick={() => void excluirImovel(i)}>Excluir</button>
              </>
            )}
          />
          <h3>Cadastrar imóvel</h3>
          <form onSubmit={salvarImovel} className="form-grid">
            <label>Tipo do imóvel
              <select value={imovel.tipo} onChange={(e) => setImovel({ ...imovel, tipo: e.target.value })}>
                {TIPOS_IMOVEL.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </label>
            <label>Título <input required placeholder="Ex.: Ap. 307 — Residencial Algodoeiro" value={imovel.titulo} onChange={(e) => setImovel({ ...imovel, titulo: e.target.value })} /></label>
            <label>Endereço <input required placeholder="Rua, número e complemento" value={imovel.endereco} onChange={(e) => setImovel({ ...imovel, endereco: e.target.value })} /></label>
            <label>Bairro <input placeholder="Bairro (opcional)" value={imovel.bairro} onChange={(e) => setImovel({ ...imovel, bairro: e.target.value })} /></label>
            <label>Cidade <input required value={imovel.cidade} onChange={(e) => setImovel({ ...imovel, cidade: e.target.value })} /></label>
            <label>Proprietário <input required placeholder="Nome do proprietário" value={imovel.proprietario_nome} onChange={(e) => setImovel({ ...imovel, proprietario_nome: e.target.value })} /></label>
            <label>Aluguel mensal (R$) <input type="number" min={0} step="0.01" value={imovel.aluguel || ''} onChange={(e) => setImovel({ ...imovel, aluguel: Number(e.target.value) || 0 })} /></label>
            <label>Condomínio mensal (R$ — 0 se não tiver) <input type="number" min={0} step="0.01" value={imovel.condominio || ''} onChange={(e) => setImovel({ ...imovel, condominio: Number(e.target.value) || 0 })} /></label>
            <label>IPTU mensal (R$ — fica como parcela a confirmar até você confirmar) <input type="number" min={0} step="0.01" value={imovel.iptu_mensal || ''} onChange={(e) => setImovel({ ...imovel, iptu_mensal: Number(e.target.value) || 0 })} /></label>
            <label>Área privativa (m²) <input type="number" min={0} step="0.01" value={imovel.area_privativa || ''} onChange={(e) => setImovel({ ...imovel, area_privativa: Number(e.target.value) || 0 })} /></label>
            <label>Quartos (se tiver) <input type="number" min={0} step={1} value={imovel.quartos || ''} onChange={(e) => setImovel({ ...imovel, quartos: Number(e.target.value) || 0 })} /></label>
            <label>Vagas de garagem (se tiver) <input type="number" min={0} step={1} value={imovel.vagas_garagem || ''} onChange={(e) => setImovel({ ...imovel, vagas_garagem: Number(e.target.value) || 0 })} /></label>
            <label>Matrícula (opcional) <input placeholder="Nº da matrícula" value={imovel.matricula} onChange={(e) => setImovel({ ...imovel, matricula: e.target.value })} /></label>
            <label>Observação <input placeholder="Detalhes do imóvel (opcional)" value={imovel.observacao} onChange={(e) => setImovel({ ...imovel, observacao: e.target.value })} /></label>
            <button type="submit">Salvar imóvel</button>
          </form>
        </section>
      )}

      {aba === 'Contatos' && <AgendaContatos />}

      {aba === 'Contratos' && (
        <section>
          <h2 className="page-title">Contratos</h2>
          <p className="muted">O contrato liga o imóvel à inquilina e ao proprietário. O código do portal é criado sozinho no cadastro — é com ele que a inquilina entra no Portal.</p>
          <Tabela
            linhas={contratos}
            colunas={['id', 'tipo', 'inquilino_nome', 'locador_nome', 'inicio', 'fim', 'dia_vencimento', 'aluguel', 'taxa_a_partir_do_aluguel', 'codigo_portal', 'status']}
            vazio="Nenhum contrato. Cadastre o primeiro no formulário abaixo."
            acoes={(c) => (
              <>
                {ehLocacao(c) && c.status === 'ativo' && <button className="btn-sm" onClick={() => void abrirPreview(c)}>Ver como inquilina</button>}
                {ehLocacao(c) && (c.status === 'ativo' || c.status === 'aguardando_chaves') && <button className="btn-sm" onClick={() => void abrirPreviewLocador(c)}>Ver como proprietário</button>}
                {c.status !== 'encerrado' && (
                  <label className="check" title={c.status === 'ativo' ? 'Desligar: volta para aguardando chaves' : 'Ligar na entrega das chaves'}>
                    <input type="checkbox" checked={c.status === 'ativo'} onChange={() => void alternarAtivoContrato(c)} /> Ativo
                  </label>
                )}
                <button className="btn-sm" onClick={() => prepararRenovacao(c)}>Renovar</button>
                {c.status === 'ativo' && <button className="btn-sm btn-danger" onClick={() => abrirEncerramento(c)}>Encerrar</button>}
              </>
            )}
          />
          {previewContrato && (
            <div className="painel painel-preview">
              <h3>Pré-visualização do Portal — {String(previewContrato.inquilino_nome)}</h3>
              <p className="aviso">É assim que a inquilina vê o Portal. Somente leitura: aqui você NÃO paga, NÃO abre chamado e NÃO altera nada. Esta visualização foi registrada na auditoria.</p>
              {previewCarregando && <p className="carregando">Carregando a visão da inquilina…</p>}
              {previewDados && (
                <>
                  <p className="muted">{String(previewDados.contrato.imovel_titulo)} — {String(previewDados.contrato.imovel_endereco)} — aluguel {formatarReais(Number(previewDados.contrato.aluguel))} — vence dia {String(previewDados.contrato.dia_vencimento)} — de {formatarData(previewDados.contrato.inicio)} a {formatarData(previewDados.contrato.fim)}</p>
                  <h3>Cobranças que ela vê</h3>
                  {previewDados.cobrancas.length === 0 ? <p className="muted">Nenhuma cobrança.</p> : previewDados.cobrancas.map((cb) => (
                    <div key={cb.id} className="card cobranca-card">
                      <p className="cobranca-topo"><span>{String(cb.descricao)}</span><span className="cobranca-valor">{formatarReais(Number(cb.valor))}</span></p>
                      <p className="cobranca-detalhe">Vence {formatarData(cb.vencimento)} • <StatusBadge valor={String(cb.status)} rotulo={ROTULO_STATUS[String(cb.status)] ?? String(cb.status)} /></p>
                      {previewDados.boletos.filter((b) => b.cobranca_id === cb.id).map((b) => (
                        <div key={b.id} className="pix-bloco">
                          <p><strong>Pix copia e cola:</strong></p>
                          <code>{String(b.pix_copia_cola)}</code>
                          <p><button onClick={() => void mostrarQrPreview(b)}>Mostrar QR Code</button></p>
                          {previewQr[b.id] && <img className="qr-img" src={previewQr[b.id]} alt="QR Code Pix" />}
                          <p className="aviso">Boleto bancário: simulado — não compensa em banco. Pague só pelo Pix.</p>
                        </div>
                      ))}
                    </div>
                  ))}
                  <h3>Chamados que ela vê</h3>
                  {previewDados.chamados.length === 0 ? <p className="muted">Nenhum chamado aberto.</p> : previewDados.chamados.map((ch) => (
                    <p key={ch.id}>{String(ch.protocolo)} — {String(ch.titulo)} — <StatusBadge valor={String(ch.status)} rotulo={ROTULO_STATUS[String(ch.status)] ?? String(ch.status)} /></p>
                  ))}
                </>
              )}
              <div className="acao-linha">
                <button onClick={() => { setPreviewContrato(null); setPreviewDados(null); setPreviewQr({}) }}>Fechar pré-visualização</button>
              </div>
            </div>
          )}
          {previewLocadorContrato && (
            <div className="painel painel-preview">
              <h3>Pré-visualização da área do proprietário — {String(previewLocadorContrato.locador_nome)}</h3>
              <p className="aviso">É assim que o proprietário vê a área dele. Somente leitura: aqui você NÃO edita, NÃO cria e NÃO altera nada. Esta visualização foi registrada na auditoria.</p>
              {previewLocadorCarregando && <p className="carregando">Carregando a visão do proprietário…</p>}
              {previewLocadorDados && (
                <>
                  {!previewLocadorDados.locadorVinculado && (
                    <p className="aviso">Este contrato ainda não tem proprietário vinculado (a conta dele ainda não foi criada). A prévia mostra o que ele vai ver quando vincular a conta pelo convite.</p>
                  )}
                  <h3>Meus imóveis</h3>
                  {previewLocadorDados.imoveis.length === 0 ? <p className="muted">Nenhum imóvel vinculado ao seu acesso.</p> : previewLocadorDados.imoveis.map((i) => (
                    <p key={Number(i.id)}>{String(i.titulo)} — {String(i.endereco)} — aluguel {formatarReais(Number(i.aluguel))}</p>
                  ))}
                  <h3>Meus contratos</h3>
                  {previewLocadorDados.contratos.length === 0 ? <p className="muted">Nenhum contrato vinculado ao seu acesso.</p> : previewLocadorDados.contratos.map((ct) => (
                    <p key={Number(ct.id)}>{String(ct.inquilino_nome)} — aluguel {formatarReais(Number(ct.aluguel))} — vence dia {String(ct.dia_vencimento)} — de {formatarData(ct.inicio)} a {formatarData(ct.fim)} — <StatusBadge valor={String(ct.status)} rotulo={ROTULO_STATUS[String(ct.status)] ?? String(ct.status)} /></p>
                  ))}
                  <h3>Demonstrativos mensais</h3>
                  <p className="muted">O aluguel é pago direto a você. Aqui você vê o demonstrativo do mês e a taxa devida à administração (10% só a partir do 2º aluguel recebido).</p>
                  {previewLocadorDados.repasses.length === 0 ? <p className="muted">Nenhum demonstrativo registrado.</p> : previewLocadorDados.repasses.map((r) => (
                    <p key={Number(r.id)}>{String(r.competencia)} — recebido {formatarReais(Number(r.bruto))} — taxa {formatarReais(Number(r.taxa_valor))} — líquido {formatarReais(Number(r.liquido))}{r.pago_em ? ` — taxa paga em ${formatarData(r.pago_em)}` : ' — taxa a pagar'}</p>
                  ))}
                  <h3>Chamados dos meus imóveis</h3>
                  {previewLocadorDados.chamados.length === 0 ? <p className="muted">Nenhum chamado.</p> : previewLocadorDados.chamados.map((ch) => (
                    <p key={Number(ch.id)}>{String(ch.protocolo)} — {String(ch.titulo)} — <StatusBadge valor={String(ch.status)} rotulo={ROTULO_STATUS[String(ch.status)] ?? String(ch.status)} /></p>
                  ))}
                </>
              )}
              <div className="acao-linha">
                <button onClick={() => { setPreviewLocadorContrato(null); setPreviewLocadorDados(null) }}>Fechar pré-visualização</button>
              </div>
            </div>
          )}
          {encerrando && (
            <div className="painel">
              <h3>Encerrar contrato — {String(encerrando.inquilino_nome)}</h3>
              <p className="muted">A rescisão precisa de 30 dias de aviso. A data sugerida já soma 30 dias a partir de hoje. O imóvel volta para vago e as cobranças futuras param de ser geradas.</p>
              <label>Data de saída do imóvel <input type="date" value={dataSaida} onChange={(e) => setDataSaida(e.target.value)} /></label>
              <div className="acao-linha">
                <button className="btn-danger" onClick={() => void confirmarEncerramento()}>Confirmar encerramento</button>
                <button onClick={() => setEncerrando(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <h3 id="form-contrato">Cadastrar contrato</h3>
          {imoveis.length === 0 ? (
            <p className="muted">Nenhum imóvel cadastrado ainda — cadastre um na aba Imóveis antes do contrato.</p>
          ) : (
          <form onSubmit={salvarContrato} className="form-grid">
            <label>Imóvel
              <select required value={novoContrato.imovel_id} onChange={(e) => setNovoContrato({ ...novoContrato, imovel_id: e.target.value })}>
                <option value="">Escolha o imóvel…</option>
                {imoveis.map((i) => <option key={i.id as number} value={String(i.id)}>{String(i.titulo)} — {rotuloTipoImovel(i.tipo)} — {formatarReais(Number(i.aluguel))}</option>)}
              </select>
            </label>
            <label>Tipo de contrato
              <select value={novoContrato.tipo} onChange={(e) => setNovoContrato({ ...novoContrato, tipo: e.target.value as TipoContrato })}>
                {TIPOS_CONTRATO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </label>
            <p className="muted">Um imóvel pode ter os 3 ao mesmo tempo: locação, administração e intermediação. Só a locação gera cobranças, lembretes e código do Portal; administração e intermediação são só documentos.</p>
            <label className="check"><input type="checkbox" checked={novoContrato.ativo} onChange={(e) => setNovoContrato({ ...novoContrato, ativo: e.target.checked })} /> Ativo — ligue na entrega das chaves</label>
            <p className="muted">Desligado, o contrato nasce como "aguardando chaves": não gera cobranças nem lembretes. Ligue aqui (ou no interruptor da lista) no dia das chaves.</p>
            <label>Inquilina (nome completo) <input required placeholder="Nome da inquilina" value={novoContrato.inquilino_nome} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_nome: e.target.value })} /></label>
            <label>E-mail da inquilina <input type="email" placeholder="Para os lembretes de vencimento" value={novoContrato.inquilino_email} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_email: e.target.value })} /></label>
            <label>Contato da inquilina <input placeholder="Telefone / WhatsApp" value={novoContrato.inquilino_contato} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_contato: e.target.value })} /></label>
            <label>Proprietário (nome completo) <input required placeholder="Nome do proprietário" value={novoContrato.locador_nome} onChange={(e) => setNovoContrato({ ...novoContrato, locador_nome: e.target.value })} /></label>
            <label>Início do contrato <input required type="date" value={novoContrato.inicio} onChange={(e) => setNovoContrato({ ...novoContrato, inicio: e.target.value })} /></label>
            <label>Fim do contrato <input required type="date" value={novoContrato.fim} onChange={(e) => setNovoContrato({ ...novoContrato, fim: e.target.value })} /></label>
            <label>Dia do vencimento (1 a 28) <input required type="number" min={1} max={28} step={1} value={novoContrato.dia_vencimento} onChange={(e) => setNovoContrato({ ...novoContrato, dia_vencimento: Number(e.target.value) || 12 })} /></label>
            <label>Aluguel mensal (R$) <input required type="number" min={0} step="0.01" value={novoContrato.aluguel || ''} onChange={(e) => setNovoContrato({ ...novoContrato, aluguel: Number(e.target.value) || 0 })} /></label>
            <label>Índice de reajuste
              <select value={novoContrato.indice} onChange={(e) => setNovoContrato({ ...novoContrato, indice: e.target.value })}>
                {INDICES_REAJUSTE.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}
              </select>
            </label>
            <label>Garantia
              <select value={novoContrato.garantia} onChange={(e) => setNovoContrato({ ...novoContrato, garantia: e.target.value })}>
                {GARANTIAS.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}
              </select>
            </label>
            <label>Valor da caução (R$ — 0 se não tiver) <input type="number" min={0} step="0.01" value={novoContrato.caucao_valor || ''} onChange={(e) => setNovoContrato({ ...novoContrato, caucao_valor: Number(e.target.value) || 0 })} /></label>
            <label>Taxa de administração (%) <input type="number" min={0} max={100} step={1} value={novoContrato.taxa_admin_pct} onChange={(e) => setNovoContrato({ ...novoContrato, taxa_admin_pct: Number(e.target.value) || 0 })} /></label>
            <label>Taxa a partir do aluguel nº <input type="number" min={1} step={1} value={novoContrato.taxa_a_partir_do_aluguel} onChange={(e) => setNovoContrato({ ...novoContrato, taxa_a_partir_do_aluguel: Number(e.target.value) || 2 })} /></label>
            <label className="check"><input type="checkbox" checked={novoContrato.lembretes_ativos} onChange={(e) => setNovoContrato({ ...novoContrato, lembretes_ativos: e.target.checked })} /> Enviar lembretes de vencimento por e-mail para a inquilina (quando o envio automático estiver ligado)</label>
            <label>Observação <textarea rows={2} placeholder="Detalhes do contrato (opcional)" value={novoContrato.observacao} onChange={(e) => setNovoContrato({ ...novoContrato, observacao: e.target.value })} /></label>
            <div className="acao-linha">
              <button type="submit">Salvar contrato</button>
              <button type="button" onClick={limparContrato}>Limpar</button>
            </div>
            <p className="muted">O código do portal (6 letras e números) é criado sozinho. A taxa é de 10% só a partir do 2º aluguel recebido. Se fechar a tela antes de salvar, o que você digitou fica guardado neste aparelho como rascunho.</p>
          </form>
          )}
          <h3>Reajustar aluguel pelo IPCA (anual)</h3>
          <p className="muted">Digite o IPCA acumulado do período (veja o índice oficial). O valor novo passa a valer nas próximas cobranças.</p>
          <form onSubmit={aplicarReajuste} className="form-narrow">
            <label>Contrato
              <select value={reajusteContratoId} onChange={(e) => setReajusteContratoId(e.target.value)}>
                <option value="">Escolha o contrato…</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)} — {formatarReais(Number(c.aluguel))}</option>)}
              </select>
            </label>
            <label>IPCA acumulado (%) <input type="number" min={0} step="0.01" value={reajusteIpca || ''} onChange={(e) => setReajusteIpca(Number(e.target.value) || 0)} /></label>
            {novoAluguelReajuste !== null && contratoReajuste && (
              <p className="muted">Novo aluguel: <strong>{formatarReais(novoAluguelReajuste)}</strong> (antes {formatarReais(Number(contratoReajuste.aluguel))}).</p>
            )}
            <button type="submit">Aplicar reajuste</button>
          </form>
        </section>
      )}

      {aba === 'Anexos' && (
        <section>
          <h2 className="page-title">Anexos de contrato</h2>
          <p className="muted">Pasta da inquilina: só você (administração) vê estes arquivos. Nem o proprietário, nem a inquilina, nem o Portal veem os anexos. O PDF é lido neste aparelho — nada vai para serviços externos.</p>
          {!anexosProntos && (
            <p className="erro-box">A pasta de anexos ainda não foi criada no banco — rode a migration 0005 no Supabase (SQL Editor). Enquanto isso, a leitura do PDF abaixo continua funcionando, mas o arquivo não será guardado.</p>
          )}
          <h3>Ler um contrato em PDF</h3>
          <p className="muted">Escolha o PDF, o sistema lê e mostra a revisão. Nada é salvo sem você confirmar. PDF escaneado (foto) não dá para ler.</p>
          <form onSubmit={(e) => void enviarELerAnexo(e)} className="form-narrow">
            <label>Tipo do documento
              <select value={anexoTipo} onChange={(e) => setAnexoTipo(e.target.value as TipoAnexo)}>
                <option value="locacao">Locação</option>
                <option value="administracao">Administração</option>
                <option value="intermediacao">Intermediação</option>
                <option value="termo">Termo</option>
                <option value="outro">Outro</option>
              </select>
            </label>
            {anexoTipo === 'termo' && <p className="muted">Termos (ex.: termo de ciência da moradora, termo do armário) ficam na pasta da inquilina. Vincule de preferência ao contrato de locação.</p>}
            <label>Inquilina (nome completo — é a pasta onde o arquivo fica)
              <input required placeholder="Ex.: Suelyn Damaceno da Silva" value={anexoInquilino} onChange={(e) => setAnexoInquilino(e.target.value)} list="lista-inquilinas" />
              <datalist id="lista-inquilinas">
                {[...new Set(contratos.map((c) => String(c.inquilino_nome)))].map((n) => <option key={n} value={n} />)}
              </datalist>
            </label>
            <label>Vincular ao contrato (opcional)
              <select value={anexoContratoId} onChange={(e) => { setAnexoContratoId(e.target.value); const ct = contratos.find((c) => String(c.id) === e.target.value); if (ct) setAnexoInquilino(String(ct.inquilino_nome)) }}>
                <option value="">Sem vínculo (ainda)</option>
                {[...contratos].sort((a, b) => (ehLocacao(a) ? 0 : 1) - (ehLocacao(b) ? 0 : 1)).map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {rotuloTipoContrato(tipoContrato(c))} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>Arquivo PDF <input type="file" accept="application/pdf,.pdf" onChange={(e) => setAnexoArquivo(e.target.files?.[0] ?? null)} /></label>
            <button type="submit" disabled={lendoPdf}>{lendoPdf ? 'Lendo o PDF…' : 'Ler o PDF e revisar'}</button>
          </form>
          {revisao && revisaoOrigem && (
            <div className="painel">
              <h3>Revisão da leitura — {revisaoOrigem.nome}</h3>
              <p className="muted">Documentos lidos: {revisao.leituras.map((l) => rotuloTipoDocumento(l.tipo)).join(', ')}.</p>
              {imovelExistenteRevisao ? (
                <p className="aviso">Imóvel já cadastrado: <strong>{String(imovelExistenteRevisao.titulo)}</strong> — será reutilizado, sem duplicar.</p>
              ) : (
                <p className="muted">Imóvel ainda não cadastrado: será criado com os dados lidos.</p>
              )}
              <ul className="section-list">
                {validarDados(revisao).map((v, i) => (
                  <li key={i}>{v.nivel === 'ok' ? '✓' : v.nivel === 'aviso' ? '⚠' : '✕'} {v.texto}</li>
                ))}
              </ul>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Campo</th><th>Valor lido</th><th>Fonte</th></tr></thead>
                  <tbody>
                    {linhasRevisao(revisao).map((linha, i) => (
                      <tr key={i}>
                        <td>{linha.secao} — {linha.rotulo}</td>
                        <td>{linha.faltando ? <span className="erro">Não encontrado — digite no formulário</span> : linha.valor}</td>
                        <td>{linha.fonte ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted">A intermediação é só conferência — a comissão não é salva no sistema (não há cadastro de comissão).</p>
              <div className="acao-linha">
                {(revisao.leituras[0]?.tipo === 'locacao' || revisao.leituras[0]?.tipo === 'administracao' || revisao.leituras[0]?.tipo === 'intermediacao') ? (
                  <button className="btn-gold" onClick={() => void cadastrarAutomaticamente()}>Cadastrar automaticamente</button>
                ) : (
                  <span className="muted">Este documento não é um contrato — o cadastro automático não se aplica aqui.</span>
                )}
                <button onClick={() => void salvarAnexoRevisao(true)}>Salvar anexo e aplicar aos formulários</button>
                <button onClick={() => void salvarAnexoRevisao(false)}>Salvar só o anexo</button>
                <button onClick={() => { setRevisao(null); setRevisaoOrigem(null) }}>Descartar</button>
              </div>
              <p className="muted">Cadastrar automaticamente cria o imóvel (ou reutiliza o que já existe) e o contrato com o tipo detectado, e guarda o anexo vinculado. O contrato nasce desligado ("aguardando chaves") — ligue na entrega das chaves. Se preferir conferir e digitar, use "aplicar aos formulários": a escolha é sempre sua.</p>
            </div>
          )}
          <h3>Pastas das inquilinas</h3>
          {anexos.length === 0 ? (
            <p className="muted">Nenhum anexo guardado ainda. Leia um PDF acima para guardar o primeiro.</p>
          ) : (
            [...new Set(anexos.map((a) => a.inquilino_nome))].map((nome) => (
              <div key={nome}>
                <h3>{nome}</h3>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Documento</th><th>Arquivo</th><th>Tamanho</th><th>Guardado em</th><th>Ações</th></tr></thead>
                    <tbody>
                      {anexos.filter((a) => a.inquilino_nome === nome).map((a) => (
                        <tr key={a.id}>
                          <td>{ROTULO_TIPO_ANEXO[a.tipo_documento]}</td>
                          <td>{a.nome_arquivo}</td>
                          <td>{formatarCelula('tamanho_bytes', a.tamanho_bytes)}</td>
                          <td>{formatarDataHora(a.created_at)}</td>
                          <td>
                            <div className="acao-linha">
                              <button className="btn-sm" onClick={() => void baixarAnexoClick(a)}>Baixar</button>
                              <button className="btn-sm" onClick={() => void lerAnexoSalvo(a)}>Ler e preencher</button>
                              <button className="btn-sm btn-danger" onClick={() => void excluirAnexoClick(a)}>Excluir</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {aba === 'Financeiro' && (
        <section>
          <h2 className="page-title">Financeiro</h2>
          <p className="muted">Aqui nascem as cobranças do mês, a baixa quando o aluguel entra e o demonstrativo do locador. O aluguel é pago direto ao locador — a administração só controla.</p>
          <Tabela
            linhas={cobrancas}
            colunas={['id', 'competencia', 'tipo', 'descricao', 'valor', 'vencimento', 'pago_em', 'status']}
            vazio="Nenhuma cobrança. Gere as cobranças do mês quando houver um contrato ativo."
            acoes={(c) => c.status === 'pendente' ? (
              <>
                <button className="btn-sm btn-gold" onClick={() => { setBaixando(c); setBaixaData(hojeISO()); setBaixaForma('pix') }}>Dar baixa</button>
                <button className="btn-sm" onClick={() => void copiarWhatsAppCobranca(c)}>Copiar WhatsApp</button>
                {envioWhatsAppDoGrupo(c) ? (
                  <span className="muted">✓ Lembrete enviado</span>
                ) : (
                  <button className="btn-sm" onClick={() => void registrarWhatsAppCobranca(c)}>Registrar envio WhatsApp</button>
                )}
                <button className="btn-sm btn-danger" onClick={() => void cancelarCobranca(c)}>Cancelar</button>
              </>
            ) : null}
          />
          {whatsPreview && (
            <div className="painel">
              <h3>Mensagem do WhatsApp (copiada)</h3>
              <pre className="whatsapp-preview">{whatsPreview}</pre>
              <p className="muted">Confira o texto, cole na conversa do WhatsApp da inquilina e envie. Depois volte aqui e toque em “Registrar envio WhatsApp” na cobrança.</p>
              <p><button type="button" className="btn-sm" onClick={() => setWhatsPreview('')}>Fechar</button></p>
            </div>
          )}
          {baixando && (
            <div className="painel">
              <h3>Dar baixa — {String(baixando.descricao)}</h3>
              <p className="muted">Valor: {formatarReais(Number(baixando.valor))} — vencimento {formatarData(baixando.vencimento)}.</p>
              <label>Data do pagamento <input type="date" value={baixaData} onChange={(e) => setBaixaData(e.target.value)} /></label>
              <label>Forma de pagamento
                <select value={baixaForma} onChange={(e) => setBaixaForma(e.target.value)}>
                  <option value="pix">Pix</option>
                  <option value="boleto">Boleto</option>
                  <option value="transferencia">Transferência</option>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="outro">Outro</option>
                </select>
              </label>
              <div className="acao-linha">
                <button className="btn-gold" onClick={() => void confirmarBaixa()}>Confirmar recebimento</button>
                <button onClick={() => setBaixando(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <p><button onClick={() => void gerarCobrancasMes(hoje.slice(0, 7))}>Gerar cobranças do mês atual</button> — gera aluguel, condomínio (quando o imóvel tem valor) e IPTU (só se confirmado), respeita vigência e pró-rata no 1º/último mês. Para lançar o condomínio separado, use a cobrança avulsa abaixo.</p>
          <h3>Encargos de atraso (multa, juros e IPCA)</h3>
          <p className="muted">Para cobranças vencidas há mais de 1 dia (tolerância). Multa de 10%, juros de 1% ao mês pro-rata e correção pelo IPCA.</p>
          <form onSubmit={lancarEncargos} className="form-narrow">
            <label>Cobrança em atraso
              <select value={encargosCobrancaId} onChange={(e) => setEncargosCobrancaId(e.target.value)}>
                <option value="">Escolha a cobrança…</option>
                {cobrancas.filter((c) => c.status === 'pendente' && String(c.vencimento) < hoje).map((c) => (
                  <option key={c.id as number} value={String(c.id)}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — venceu {formatarData(c.vencimento)}</option>
                ))}
              </select>
            </label>
            <label>IPCA do período (%) — 0 se não for corrigir <input type="number" min={0} step="0.01" value={encargosIpca || ''} onChange={(e) => setEncargosIpca(Number(e.target.value) || 0)} /></label>
            {calculoEncargos && !calculoEncargos.dentroDoPrazo && (
              <p className="muted">{calculoEncargos.explicacao}</p>
            )}
            {calculoEncargos && calculoEncargos.dentroDoPrazo && (
              <p className="muted">Esta cobrança ainda está no prazo — não há encargos a lançar.</p>
            )}
            <button type="submit">Lançar encargos</button>
          </form>
          <h3>Lançar cobrança avulsa</h3>
          <p className="muted">Para condomínio, IPTU avulso, consumo ou qualquer outro valor do contrato.</p>
          <form onSubmit={lancarAvulsa} className="form-narrow">
            <label>Contrato
              <select value={avulsa.contrato_id} onChange={(e) => setAvulsa({ ...avulsa, contrato_id: e.target.value })}>
                <option value="">Escolha o contrato…</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>Tipo
              <select value={avulsa.tipo} onChange={(e) => setAvulsa({ ...avulsa, tipo: e.target.value })}>
                <option value="aluguel">Aluguel</option>
                <option value="condominio">Condomínio</option>
                <option value="iptu">IPTU</option>
                <option value="consumo">Consumo</option>
                <option value="outros">Outros</option>
              </select>
            </label>
            <label>Descrição <input required placeholder="Ex.: Condomínio de dezembro" value={avulsa.descricao} onChange={(e) => setAvulsa({ ...avulsa, descricao: e.target.value })} /></label>
            <label>Valor (R$) <input required type="number" min={0} step="0.01" value={avulsa.valor || ''} onChange={(e) => setAvulsa({ ...avulsa, valor: Number(e.target.value) || 0 })} /></label>
            <label>Vencimento <input required type="date" value={avulsa.vencimento} onChange={(e) => setAvulsa({ ...avulsa, vencimento: e.target.value })} /></label>
            <button type="submit">Lançar cobrança</button>
          </form>
          <h3>Demonstrativo ao locador</h3>
          <p className="muted">O aluguel é pago direto ao locador — a administração não recebe nem repassa o dinheiro. O demonstrativo mostra o que ele recebeu no mês e quanto da taxa é devido à administração (10% só a partir do 2º aluguel recebido).</p>
          <form onSubmit={gerarDemonstrativo} className="form-narrow">
            <label>Contrato
              <select value={demoContratoId} onChange={(e) => setDemoContratoId(e.target.value)}>
                <option value="">Escolha o contrato…</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>Mês <input type="month" value={demoCompetencia} onChange={(e) => setDemoCompetencia(e.target.value)} /></label>
            {demoContrato && (
              <p className="muted">Aluguel recebido no mês: <strong>{formatarReais(demoBruto)}</strong> • Taxa devida: <strong>{formatarReais(demoTaxa?.taxa ?? 0)}</strong> • Líquido do locador: <strong>{formatarReais(demoBruto - (demoTaxa?.taxa ?? 0))}</strong></p>
            )}
            <button type="submit">Gerar demonstrativo</button>
          </form>
          <Tabela
            linhas={repasses.map((r) => ({ ...r, contrato_id: `Contrato ${String(r.contrato_id)} — ${String(contratos.find((c) => Number(c.id) === Number(r.contrato_id))?.inquilino_nome ?? '')}` }))}
            colunas={['contrato_id', 'competencia', 'bruto', 'taxa_pct', 'taxa_valor', 'liquido', 'pago_em']}
            vazio="Nenhum demonstrativo gerado ainda."
            acoes={(r) => !r.pago_em ? (
              <button className="btn-sm" onClick={() => void marcarTaxaRecebida(r)}>Taxa recebida</button>
            ) : null}
          />
        </section>
      )}

      {aba === 'Documentos & Relatórios' && <DocumentosFinanceiros />}

      {aba === 'Boletos & Pix' && (
        <section>
          <h2 className="page-title">Boletos & Pix</h2>
          <p className="muted">O Pix é de verdade: o dinheiro vai direto para a conta da chave cadastrada. O boleto é simulado — sem convênio, não compensa em banco. Pague só pelo Pix.</p>
          <Tabela linhas={boletos} colunas={['id', 'beneficiario', 'valor', 'vencimento', 'tipo_chave_pix', 'status']} vazio="Nenhum Pix gerado ainda." />
          <p className="aviso">Boleto bancário: SIMULADO — sem convênio, não compensa em banco. Pague só pelo Pix.</p>
          <h3>Gerar Pix (cola e QR Code)</h3>
          <form onSubmit={gerarPix} className="form-narrow">
            <label>Cobrança (opcional — preenche o valor)
              <select value={pixForm.cobranca_id} onChange={(e) => escolherCobrancaPix(e.target.value)}>
                <option value="">Avulso (sem cobrança)</option>
                {cobrancas.filter((c) => c.status === 'pendente').map((c) => (
                  <option key={c.id as number} value={String(c.id)}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — vence {formatarData(c.vencimento)}</option>
                ))}
              </select>
            </label>
            <label>Conta de recebimento (opcional — preenche beneficiário e chave)
              <select value={pixForm.conta_id} onChange={(e) => escolherContaPix(e.target.value)}>
                <option value="">Digitar manualmente</option>
                {contasRecebimento.map((ct) => (
                  <option key={ct.id as number} value={String(ct.id)}>{String(ct.rotulo)} — {String(ct.banco)}</option>
                ))}
              </select>
            </label>
            <label>Beneficiário <input required placeholder="Nome de quem recebe" value={pixForm.beneficiario} onChange={(e) => setPixForm({ ...pixForm, beneficiario: e.target.value })} /></label>
            <label>Cidade <input required placeholder="Cidade da conta" value={pixForm.cidade} onChange={(e) => setPixForm({ ...pixForm, cidade: e.target.value })} /></label>
            <label>Tipo da chave Pix
              <select value={pixForm.tipo} onChange={(e) => setPixForm({ ...pixForm, tipo: e.target.value as TipoChavePix })}>
                <option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="telefone">Telefone</option><option value="email">E-mail</option><option value="aleatoria">Aleatória</option>
              </select>
            </label>
            <label>Chave Pix <input required placeholder="Chave Pix de quem recebe" value={pixForm.chave} onChange={(e) => setPixForm({ ...pixForm, chave: e.target.value })} /></label>
            <label>Valor (R$) <input required type="number" min={0} step="0.01" value={pixForm.valor || ''} onChange={(e) => setPixForm({ ...pixForm, valor: Number(e.target.value) || 0 })} /></label>
            <button type="submit">Gerar Pix + QR Code</button>
          </form>
          {qr && <div><img src={qr} alt="QR Code Pix" width={220} /><p><button onClick={() => baixarDataUrl(qr, 'pix-qrcode.png')}>Baixar QR Code (PNG)</button></p></div>}
          <h3>Contas de recebimento</h3>
          <p className="muted">Contas dos proprietários para receber o Pix. Cadastre uma vez e use sempre que gerar o Pix.</p>
          <Tabela linhas={contasRecebimento} colunas={['proprietario_nome', 'rotulo', 'banco', 'agencia', 'conta', 'tipo_conta', 'titular_nome', 'padrao']} vazio="Nenhuma conta cadastrada. Cadastre a conta do proprietário abaixo." />
          <form onSubmit={salvarConta} className="form-narrow">
            <label>Proprietário <input required placeholder="Nome do proprietário" value={contaForm.proprietario_nome} onChange={(e) => setContaForm({ ...contaForm, proprietario_nome: e.target.value })} /></label>
            <label>Rótulo da conta <input required placeholder="Ex.: Conta do Claudio — Banco do Brasil" value={contaForm.rotulo} onChange={(e) => setContaForm({ ...contaForm, rotulo: e.target.value })} /></label>
            <label>Banco <input required placeholder="Nome do banco" value={contaForm.banco} onChange={(e) => setContaForm({ ...contaForm, banco: e.target.value })} /></label>
            <label>Agência <input required value={contaForm.agencia} onChange={(e) => setContaForm({ ...contaForm, agencia: e.target.value })} /></label>
            <label>Conta <input required value={contaForm.conta} onChange={(e) => setContaForm({ ...contaForm, conta: e.target.value })} /></label>
            <label>Tipo da conta
              <select value={contaForm.tipo_conta} onChange={(e) => setContaForm({ ...contaForm, tipo_conta: e.target.value })}>
                <option value="corrente">Corrente</option>
                <option value="poupanca">Poupança</option>
                <option value="pagamento">Pagamento</option>
              </select>
            </label>
            <label>Titular da conta <input required placeholder="Nome do titular" value={contaForm.titular_nome} onChange={(e) => setContaForm({ ...contaForm, titular_nome: e.target.value })} /></label>
            <label>Documento do titular <input required placeholder="CPF ou CNPJ" value={contaForm.titular_doc} onChange={(e) => setContaForm({ ...contaForm, titular_doc: e.target.value })} /></label>
            <label>Tipo da chave Pix
              <select value={contaForm.tipo_chave_pix} onChange={(e) => setContaForm({ ...contaForm, tipo_chave_pix: e.target.value as TipoChavePix })}>
                <option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="telefone">Telefone</option><option value="email">E-mail</option><option value="aleatoria">Aleatória</option>
              </select>
            </label>
            <label>Chave Pix <input required placeholder="Chave Pix da conta" value={contaForm.chave_pix} onChange={(e) => setContaForm({ ...contaForm, chave_pix: e.target.value })} /></label>
            <label>Cidade <input required value={contaForm.cidade} onChange={(e) => setContaForm({ ...contaForm, cidade: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={contaForm.padrao} onChange={(e) => setContaForm({ ...contaForm, padrao: e.target.checked })} /> Conta padrão deste proprietário</label>
            <button type="submit">Salvar conta</button>
          </form>
        </section>
      )}

      {aba === 'Chamados' && (
        <section>
          <h2 className="page-title">Chamados</h2>
          <p className="muted">A administração recebe, classifica (arts. 22/23 da Lei do Inquilinato) e direciona — não orça, não contrata e não gerencia obra.</p>
          <Tabela
            linhas={chamados}
            colunas={['protocolo', 'tipo', 'titulo', 'prioridade', 'responsavel_lei', 'status']}
            vazio="Nenhum chamado. Registre uma demanda na aba Demandas."
            acoes={(c) => c.status === 'fechado' ? null : (
              <>
                <button className="btn-sm" onClick={() => { setRespondendo(c); setRespostaTexto(''); setRespostaStatus('em_analise'); setRespostaResponsavel('') }}>Responder</button>
                <button className="btn-sm btn-danger" onClick={() => void fecharChamado(c)}>Fechar</button>
              </>
            )}
          />
          {respondendo && (
            <div className="painel">
              <h3>Responder — {String(respondendo.protocolo)} — {String(respondendo.titulo)}</h3>
              <form onSubmit={enviarResposta}>
                <label>Resposta <textarea rows={3} required value={respostaTexto} onChange={(e) => setRespostaTexto(e.target.value)} placeholder="O que foi feito ou para quem foi direcionado…" /></label>
                <label>Novo status
                  <select value={respostaStatus} onChange={(e) => setRespostaStatus(e.target.value)}>
                    {STATUS_CHAMADO.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
                  </select>
                </label>
                <label>Responsabilidade (Lei do Inquilinato, arts. 22/23)
                  <select value={respostaResponsavel} onChange={(e) => setRespostaResponsavel(e.target.value)}>
                    <option value="">Manter como está</option>
                    <option value="locador">Do locador</option>
                    <option value="locatario">Do inquilino</option>
                  </select>
                </label>
                <div className="acao-linha">
                  <button type="submit">Enviar resposta</button>
                  <button type="button" onClick={() => setRespondendo(null)}>Cancelar</button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}

      {aba === 'Notificações' && <Notificacoes />}

      {aba === 'Demandas' && (
        <section>
          <h2 className="page-title">Demandas</h2>
          <p className="muted">Toda demanda vira um chamado com protocolo. A administração recebe, classifica de quem é a responsabilidade (arts. 22/23 da Lei do Inquilinato) e direciona ao responsável — não orça, não contrata e não gerencia obra, nem para orçamentos.</p>
          <h3>Registrar demanda</h3>
          <form onSubmit={registrarDemanda} className="form-narrow">
            <label>Contrato
              <select required value={novaDemanda.contrato_id} onChange={(e) => setNovaDemanda({ ...novaDemanda, contrato_id: e.target.value })}>
                <option value="">Escolha o contrato…</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>Tipo
              <select value={novaDemanda.tipo} onChange={(e) => setNovaDemanda({ ...novaDemanda, tipo: e.target.value })}>
                {TIPOS_CHAMADO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </label>
            <label>Título <input required placeholder="Ex.: Chuveiro sem acabamento no registro" value={novaDemanda.titulo} onChange={(e) => setNovaDemanda({ ...novaDemanda, titulo: e.target.value })} /></label>
            <label>Descrição <textarea rows={3} required placeholder="O que aconteceu, onde e desde quando…" value={novaDemanda.descricao} onChange={(e) => setNovaDemanda({ ...novaDemanda, descricao: e.target.value })} /></label>
            <label>Prioridade
              <select value={novaDemanda.prioridade} onChange={(e) => setNovaDemanda({ ...novaDemanda, prioridade: e.target.value })}>
                {PRIORIDADES.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
              </select>
            </label>
            <label>Responsabilidade (Lei do Inquilinato, arts. 22/23)
              <select value={novaDemanda.responsavel_lei} onChange={(e) => setNovaDemanda({ ...novaDemanda, responsavel_lei: e.target.value })}>
                <option value="">Ainda vou classificar</option>
                <option value="locador">Do locador</option>
                <option value="locatario">Do inquilino</option>
              </select>
            </label>
            <button type="submit">Registrar demanda</button>
          </form>
          <p>Demandas abertas: <strong>{chamadosAbertos.length}</strong> • Total de demandas: <strong>{chamados.length}</strong></p>
          <Tabela linhas={chamados} colunas={['protocolo', 'tipo', 'titulo', 'prioridade', 'responsavel_lei', 'status']} vazio="Nenhuma demanda registrada." />
        </section>
      )}

      {aba === 'Consumo' && (
        <section>
          <h2 className="page-title">Consumo</h2>
          <p className="muted">Contas de luz, água e gás do imóvel. Registre a conta e lance a cobrança quando for repassar à inquilina.</p>
          <Tabela
            linhas={consumo}
            colunas={['id', 'tipo', 'concessionaria', 'leitura_anterior', 'leitura_atual', 'consumo', 'valor_total', 'vencimento', 'status']}
            vazio="Nenhuma conta de consumo registrada."
            acoes={(c) => c.status === 'pendente' && Number(c.valor_total) > 0 && !c.cobranca_id ? (
              <button className="btn-sm" onClick={() => void lancarCobrancaConsumo(c)}>Lançar cobrança</button>
            ) : null}
          />
          <h3>Registrar conta de consumo</h3>
          <form onSubmit={registrarContaConsumo} className="form-narrow">
            <label>Contrato
              <select required value={novaConta.contrato_id} onChange={(e) => setNovaConta({ ...novaConta, contrato_id: e.target.value })}>
                <option value="">Escolha o contrato…</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>Tipo
              <select value={novaConta.tipo} onChange={(e) => setNovaConta({ ...novaConta, tipo: e.target.value })}>
                <option value="luz">Luz</option>
                <option value="agua">Água</option>
                <option value="gas">Gás</option>
                <option value="internet">Internet</option>
                <option value="telefone">Telefone</option>
                <option value="outros">Outros</option>
              </select>
            </label>
            <label>Concessionária <input placeholder="Ex.: CPFL, DAE, Comgás" value={novaConta.concessionaria} onChange={(e) => setNovaConta({ ...novaConta, concessionaria: e.target.value })} /></label>
            <label>Leitura anterior <input type="number" step="0.01" value={novaConta.leitura_anterior || ''} onChange={(e) => setNovaConta({ ...novaConta, leitura_anterior: Number(e.target.value) || 0 })} /></label>
            <label>Leitura atual <input type="number" step="0.01" value={novaConta.leitura_atual || ''} onChange={(e) => setNovaConta({ ...novaConta, leitura_atual: Number(e.target.value) || 0 })} /></label>
            <label>Valor total da conta (R$) <input required type="number" min={0} step="0.01" value={novaConta.valor_total || ''} onChange={(e) => setNovaConta({ ...novaConta, valor_total: Number(e.target.value) || 0 })} /></label>
            <label>Vencimento <input required type="date" value={novaConta.vencimento} onChange={(e) => setNovaConta({ ...novaConta, vencimento: e.target.value })} /></label>
            <button type="submit">Registrar conta</button>
          </form>
          <h3>Calculadora proporcional</h3>
          <select value={calc.metodo} onChange={(e) => setCalc({ ...calc, metodo: e.target.value as typeof calc.metodo })}>
            <option value="prorata_dias">Pró-rata por dias de ocupação</option>
            <option value="leitura">Por leitura do medidor</option>
            <option value="rateio">Por rateio (percentual)</option>
          </select>
          <div className="form-grid mt-8">
            <label>Valor total da conta <input type="number" value={calc.valorTotal} onChange={(e) => setCalc({ ...calc, valorTotal: Number(e.target.value) })} /></label>
            <label>Dias ocupados <input type="number" value={calc.diasOcupados} onChange={(e) => setCalc({ ...calc, diasOcupados: Number(e.target.value) })} /></label>
            <label>Dias do período <input type="number" value={calc.diasPeriodo} onChange={(e) => setCalc({ ...calc, diasPeriodo: Number(e.target.value) })} /></label>
            <label>Leitura anterior <input type="number" value={calc.leituraAnterior} onChange={(e) => setCalc({ ...calc, leituraAnterior: Number(e.target.value) })} /></label>
            <label>Leitura atual <input type="number" value={calc.leituraAtual} onChange={(e) => setCalc({ ...calc, leituraAtual: Number(e.target.value) })} /></label>
            <label>Tarifa (R$ por unidade) <input type="number" step="0.0001" value={calc.tarifa} onChange={(e) => setCalc({ ...calc, tarifa: Number(e.target.value) })} /></label>
            <label>Percentual do rateio <input type="number" value={calc.percentual} onChange={(e) => setCalc({ ...calc, percentual: Number(e.target.value) })} /></label>
            <button onClick={calcular}>Calcular</button>
          </div>
        </section>
      )}

      {aba === 'Lembretes' && (
        <section>
          <h2 className="page-title">Lembretes</h2>
          <p>Envio automático: <strong>{config?.geral_ativo ? 'LIGADO' : 'DESLIGADO'}</strong> — todo dia às 09:00, só para contratos com lembretes ligados e e-mail da inquilina cadastrado. Dias antes: {String(config?.dias_antes ?? 5)} • No dia: {config?.enviar_no_dia ? 'sim' : 'não'} • Dias depois: {String(config?.dias_depois ?? 1)}</p>
          <p>
            <button onClick={() => void alternarGeral()} disabled={alternandoGeral}>
              {alternandoGeral ? 'Mudando…' : config?.geral_ativo ? 'Desligar envio automático' : 'Ligar envio automático'}
            </button>
          </p>
          <p className="muted">Com o geral desligado, nada é enviado sozinho. O e-mail de teste abaixo funciona mesmo desligado — é só uma prévia real na sua caixa de entrada. Para os e-mails saírem de verdade, falta configurar a senha de app do Gmail nos secrets da função (veja README, seção Lembretes).</p>
          {contratosSemEmail.length > 0 && (
            <p><strong>Atenção:</strong> {contratosSemEmail.map((c) => String(c.inquilino_nome)).join(', ')} {contratosSemEmail.length === 1 ? 'tem' : 'têm'} lembretes ligados, mas sem e-mail cadastrado — {contratosSemEmail.length === 1 ? 'o lembrete dele fica' : 'os lembretes ficam'} como “ignorado” no histórico. Cadastre o e-mail no contrato.</p>
          )}
          <h3>Prévia do e-mail</h3>
          <p className="muted">Veja exatamente como a inquilina vai receber, antes de qualquer envio. A prévia usa os ajustes do formulário abaixo (salve para valer no envio real).</p>
          {cobrancasPendentes.length > 0 ? (
            <label className="campo-longo mb-8">Cobrança para a prévia
              <select value={previewCobranca ? String(previewCobranca.id) : ''} onChange={(e) => setPreviewCobrancaId(e.target.value)}>
                {cobrancasPendentes.map((c) => {
                  const ct = contratos.find((x) => Number(x.id) === Number(c.contrato_id))
                  return (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(ct?.inquilino_nome ?? 'Inquilino(a)')} — {formatarData(c.vencimento)} — {formatarReais(Number(c.valor))}
                    </option>
                  )
                })}
              </select>
            </label>
          ) : (
            <p className="muted">Nenhuma cobrança pendente no sistema — a prévia abaixo usa dados de exemplo.</p>
          )}
          {previewExemplo && <p className="muted">Dados de exemplo — nenhuma cobrança pendente.</p>}
          <div className="email-preview">
            <p><strong>Assunto:</strong> {emailPreview.assunto}</p>
            <div dangerouslySetInnerHTML={{ __html: emailPreview.html }} />
          </div>
          <p className="mt-12">
            <button onClick={() => void enviarTeste()} disabled={enviandoTeste}>{enviandoTeste ? 'Enviando…' : 'Enviar e-mail de teste para mim'}</button>{' '}
            <button onClick={() => void enviarManual()} disabled={enviandoManual || !config?.geral_ativo}>{enviandoManual ? 'Enviando…' : 'Enviar lembretes de hoje'}</button>
          </p>
          <p className="muted">O teste manda a prévia acima para adm.lucasimoveisx@gmail.com. “Enviar lembretes de hoje” dispara a rotina do dia agora, sem esperar as 09:00 — e só funciona com o geral ligado.</p>
          <h3>Ajustes do lembrete</h3>
          <form onSubmit={salvarConfigLembretes} className="form-narrow">
            <label>Dias antes do vencimento <input type="number" min={0} step={1} value={configForm.dias_antes} onChange={(e) => setConfigForm({ ...configForm, dias_antes: Number(e.target.value) || 0 })} /></label>
            <label className="check"><input type="checkbox" checked={configForm.enviar_no_dia} onChange={(e) => setConfigForm({ ...configForm, enviar_no_dia: e.target.checked })} /> Enviar também no dia do vencimento</label>
            <label>Dias depois do vencimento <input type="number" min={0} step={1} value={configForm.dias_depois} onChange={(e) => setConfigForm({ ...configForm, dias_depois: Number(e.target.value) || 0 })} /></label>
            <label>Assunto do e-mail <input value={configForm.assunto} onChange={(e) => setConfigForm({ ...configForm, assunto: e.target.value })} /></label>
            <label>Texto do e-mail <textarea rows={4} value={configForm.corpo} onChange={(e) => setConfigForm({ ...configForm, corpo: e.target.value })} /></label>
            <p className="muted">Use no texto: {'{{inquilino}}'}, {'{{imovel}}'}, {'{{valor}}'}, {'{{vencimento}}'}, {'{{pix}}'}.</p>
            <label>Assinatura <input value={configForm.assinatura} onChange={(e) => setConfigForm({ ...configForm, assinatura: e.target.value })} /></label>
            <button type="submit">Salvar ajustes</button>
          </form>
          <h3>Histórico de envios</h3>
          <Tabela
            linhas={historicoEnvios}
            colunas={['created_at', 'destinatario', 'momento', 'status', 'erro']}
            vazio="Nenhum envio registrado ainda."
          />
        </section>
      )}

      {aba === 'Backup & Segurança' && (
        <section>
          <h2 className="page-title">Backup & Segurança</h2>
          <p><button onClick={() => void exportar()}>Exportar backup (JSON + checksum SHA-256)</button></p>
          <p>Restaurar backup (só o responsável): <input type="file" accept=".json" onChange={restaurar} /></p>
          <p className="muted">Senhas nunca entram no backup. Restauração completa exige service_role — veja README, seção Backup.</p>
        </section>
      )}

      {aba === 'Gerenciador de acessos' && (
        <section>
          <h2 className="page-title">Gerenciador de acessos</h2>
          <p className="muted">Todos os acessos num só lugar: quem entra, com qual papel, se está ativo e quando entrou pela última vez. Daqui você reenvia convite, reenvia o e-mail de redefinição de senha e ativa ou desativa um acesso — sem precisar abrir outra tela.</p>
          <h3>Gerar convite — a pessoa cria a própria conta</h3>
          <p className="muted">Você não precisa criar a conta de ninguém: gere o código, mande o link, e a pessoa cria e-mail e senha sozinha. O código vale 7 dias e só pode ser usado uma vez.</p>
          <form onSubmit={gerarConvite} className="form-narrow">
            <label>
              Papel
              <select value={novoConvite.papel} onChange={(e) => setNovoConvite({ ...novoConvite, papel: e.target.value as Papel })}>
                <option value="inquilino">Inquilino(a)</option>
                <option value="locador">Proprietário (locador)</option>
                <option value="admin">Administração (Lucas e Alice)</option>
              </select>
            </label>
            <input placeholder="Nome da pessoa (opcional)" value={novoConvite.nome_sugerido} onChange={(e) => setNovoConvite({ ...novoConvite, nome_sugerido: e.target.value })} />
            <input type="email" placeholder="E-mail permitido (opcional — só esse e-mail pode usar)" value={novoConvite.email_permitido} onChange={(e) => setNovoConvite({ ...novoConvite, email_permitido: e.target.value })} />
            <label>
              Vincular contrato (locador/inquilino)
              <select value={novoConvite.contrato_id} onChange={(e) => setNovoConvite({ ...novoConvite, contrato_id: e.target.value })}>
                <option value="">Sem vínculo</option>
                {contratosLocacaoAtivos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>
              Vincular imóvel (locador)
              <select value={novoConvite.imovel_id} onChange={(e) => setNovoConvite({ ...novoConvite, imovel_id: e.target.value })}>
                <option value="">Sem vínculo</option>
                {imoveis.map((i) => <option key={i.id as number} value={String(i.id)}>{String(i.titulo)} — {rotuloTipoImovel(i.tipo)}</option>)}
              </select>
            </label>
            <button type="submit">Gerar convite</button>
          </form>
          {ultimoConvite && (
            <p>
              Último convite: <code>{ultimoConvite.codigo}</code> —{' '}
              <a href={linkConvite(ultimoConvite.codigo)} target="_blank" rel="noreferrer">{linkConvite(ultimoConvite.codigo)}</a>{' '}
              <button onClick={() => { copiarTexto(linkConvite(ultimoConvite.codigo)); setMsg('Link copiado.') }}>Copiar link</button>{' '}
              <a href={linkEmailConvite(ultimoConvite)}>Reenviar por e-mail</a>
            </p>
          )}
          <h3>Convites</h3>
          {convites.length === 0 ? (
            <p>Nenhum convite gerado. Rode a migration 0002 no Supabase para ativar os convites.</p>
          ) : (
            <div className="table-wrap">
            <table>
              <thead><tr>{['Código', 'Papel', 'E-mail', 'Expira', 'Status', 'Ações'].map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {convites.map((cv) => (
                  <tr key={cv.id}>
                    <td><code>{cv.codigo}</code></td>
                    <td>{ROTULO_PAPEL[cv.papel]}</td>
                    <td>{cv.email_permitido ?? '—'}</td>
                    <td>{new Date(cv.expira_em).toLocaleDateString('pt-BR')}</td>
                    <td><StatusBadge valor={statusConvite(cv)} /></td>
                    <td>
                      <button className="btn-sm" onClick={() => { copiarTexto(linkConvite(cv.codigo)); setMsg('Link copiado.') }}>Copiar link</button>{' '}
                      <a href={linkEmailConvite(cv)}>Reenviar</a>{' '}
                      {statusConvite(cv) === 'pendente' && <button className="btn-sm btn-danger" onClick={() => void revogar(cv.id)}>Revogar</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
          <h3>Acessos já criados</h3>
          <Tabela
            linhas={acessos}
            colunas={['nome', 'email', 'telefone', 'papel', 'responsavel', 'ativo', 'ultimo_acesso']}
            vazio="Nenhum acesso além do seu."
            acoes={(a) => (
              <>
                <button className="btn-sm" onClick={() => void redefinirSenhaAcesso(a)}>Redefinir senha</button>
                <button className="btn-sm btn-danger" disabled={String(a.id) === perfil.id} onClick={() => void alternarAtivoAcesso(a)}>
                  {a.ativo ? 'Desativar' : 'Reativar'}
                </button>
              </>
            )}
          />
          <p className="muted">Quem esquecer a senha pede ao responsável, que envia o e-mail de redefinição pelo botão ao lado do nome. Trocar a senha de outra pessoa diretamente não é possível daqui — isso exigiria uma função no servidor (Edge Function) com a chave de serviço, que nunca vai para o navegador.</p>
          <p className="muted">O primeiro acesso (Lucas, responsável) é criado no Supabase — depois disso, todo mundo entra por convite. Quem não tem acesso não consegue entrar: o acesso inativo é bloqueado na tela de login.</p>
        </section>
      )}

      {aba === 'Auditoria' && (
        <section>
          <h2 className="page-title">Auditoria</h2>
          <p className="muted">Tudo o que foi feito no sistema, em ordem — criação, baixa, reajuste, convites e mais.</p>
          <Tabela linhas={auditoria} colunas={['acao', 'entidade', 'usuario_nome', 'detalhe', 'created_at']} vazio="Nenhuma ação registrada ainda." />
        </section>
      )}

      {aba === 'Seguros' && <Seguros />}
      </>
      )}
    </main>
    </div>
  )
}
