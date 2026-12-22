import { useConfirmacao } from '../components/confirmacao'
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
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
import { registrarAuditoria, registrarHistoricoManual, excluirHistorico } from '../lib/auditoria'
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
  urlVisualizarAnexo,
  atualizarAnexo,
  categoriaDoAnexo,
  CATEGORIAS_PASTA,
  erroAnexoAmigavel,
  ROTULO_TIPO_ANEXO,
  type AnexoContrato,
  type TipoAnexo,
} from '../lib/anexos'
import Agenda from './Agenda'
const DocumentosFinanceiros = lazy(() => import('./DocumentosFinanceiros'))
const Notificacoes = lazy(() => import('./Notificacoes'))
const AgendaContatos = lazy(() => import('./AgendaContatos'))
const Seguros = lazy(() => import('./Seguros'))
import {
  STATUS_ACOMPANHAMENTO,
  DESTINOS_ACOMPANHAMENTO as DESTINOS_BASE,
  statusAcompanhamentoDe,
  statusLegadoDe,
  rotuloStatusChamado,
  rotuloDestinoChamado,
  chamadoAberto,
  chamadoConcluido,
  chamadoAguardandoTerceiro,
  chamadoAtrasado as chamadoAtrasadoCanonico,
  grupoResponsavelChamado,
} from '../lib/chamados'
import { estadoPagamentoSeguro, urlVisualizarApolice, baixarApolice, type Seguro } from '../lib/seguros'
import { resumoCaucao } from '../lib/caucao'
import { ROTULO_METODO_CONDOMINIO, metodoCondominioDe, type MetodoCondominio } from '../lib/condominio'
import { contarNaoLidas } from '../lib/notificacoes'
import {
  gerarEventosAutomaticos,
  tarefaParaEvento,
  aplicarEstado,
  filtrarCategorias,
} from '../lib/agenda'

type Row = Record<string, unknown>
const ABAS = ['Visão Geral', 'Agenda', 'Clientes', 'Imóveis', 'Contatos', 'Contratos', 'Anexos', 'Laudos de vistoria', 'Financeiro', 'Documentos & Relatórios', 'Chamados', 'Notificações', 'Demandas', 'Pix direto', 'Consumo', 'Lembretes', 'Backup & Segurança', 'Gerenciador de acessos', 'Auditoria', 'Seguros'] as const

// Abas de uso diário (primeira linha da navegação); as demais caem na
// segunda linha sozinhas — uma aba nova não precisa de ajuste aqui.
const ABAS_PRIMARIAS: (typeof ABAS)[number][] = ['Visão Geral', 'Agenda', 'Clientes', 'Contratos', 'Imóveis', 'Financeiro']

// Rótulo curto das abas no celular (<640px): só a primeira palavra.
const ROTULO_CURTO: Record<string, string> = {
  'Visão Geral': 'Visão',
  'Pix direto': 'Pix',
  'Backup & Segurança': 'Backup',
  'Gerenciador de acessos': 'Acessos',
  'Documentos & Relatórios': 'Documentos',
  'Laudos de vistoria': 'Laudos',
  'Notificações': 'Avisos',
}

// Setores da página principal: cartões pequenos de atalho (3 por linha
// no desktop, 2 no celular), no estilo da referência aprovada por
// Lucas, mantendo verde/dourado. Ícones são SVG próprios (sem lib).
type Aba = (typeof ABAS)[number]
const SLUG_ABA: Record<Aba, string> = {
  'Visão Geral': 'visao-geral', Agenda: 'agenda', Clientes: 'clientes', Imóveis: 'imoveis',
  Contatos: 'contatos', Contratos: 'contratos', Anexos: 'anexos', 'Laudos de vistoria': 'laudos',
  Financeiro: 'financeiro', 'Documentos & Relatórios': 'documentos', Chamados: 'chamados',
  Notificações: 'notificacoes', Demandas: 'demandas', 'Pix direto': 'boletos-pix',
  Consumo: 'consumo', Lembretes: 'lembretes', 'Backup & Segurança': 'backup',
  'Gerenciador de acessos': 'acessos', Auditoria: 'auditoria', Seguros: 'seguros',
}
function abaDaUrl(): Aba {
  try {
    const slug = new URLSearchParams(window.location.search).get('aba')
    return ABAS.find((a) => SLUG_ABA[a] === slug) ?? 'Visão Geral'
  } catch { return 'Visão Geral' }
}
function clienteDaUrl(): string {
  try { return new URLSearchParams(window.location.search).get('cliente') ?? '' } catch { return '' }
}
function normalizarBusca(texto: unknown): string {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
}
const SETORES: { titulo: string; itens: { aba: Aba; titulo: string; descricao: string; icone: string; cor: number }[] }[] = [
  {
    titulo: 'Operação',
    itens: [
      { aba: 'Agenda', titulo: 'Agenda', descricao: 'Hoje, atrasos e próximos passos', cor: 1, icone: 'M5 3v3M19 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z' },
      { aba: 'Contratos', titulo: 'Contratos', descricao: 'Locação, administração e intermediação', cor: 2, icone: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5' },
      { aba: 'Imóveis', titulo: 'Imóveis', descricao: 'Carteira e disponibilidade', cor: 3, icone: 'M4 11l8-7 8 7M6 9v11h12V9M10 20v-6h4v6' },
      { aba: 'Chamados', titulo: 'Chamados', descricao: 'Manutenção e responsabilidades', cor: 4, icone: 'M12 3l10 18H2zM12 10v5M12 18h.01' },
      { aba: 'Demandas', titulo: 'Demandas', descricao: 'Pedidos e acompanhamentos', cor: 5, icone: 'M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11' },
      { aba: 'Laudos de vistoria', titulo: 'Laudos de vistoria', descricao: 'Entrada, saída e apontamentos pós-entrega', cor: 6, icone: 'M6 3h12v18H6zM9 8l2 2 4-4M9 15h6M9 18h4' },
    ],
  },
  {
    titulo: 'Financeiro',
    itens: [
      { aba: 'Financeiro', titulo: 'Financeiro', descricao: 'Cobranças, baixas e demonstrativos', cor: 3, icone: 'M4 7h16v12H4zM4 7a2 2 0 0 1 2-2h12v4M16 14h.01' },
      { aba: 'Pix direto', titulo: 'Pix direto', descricao: 'Pix, QR Code e envios', cor: 1, icone: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v.01M14 20h.01M20 20v.01' },
      { aba: 'Documentos & Relatórios', titulo: 'Documentos', descricao: 'Contas, comprovantes e relatórios', cor: 6, icone: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
      { aba: 'Seguros', titulo: 'Seguros', descricao: 'Apólices e renovações', cor: 2, icone: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6zM9 12l2 2 4-4' },
    ],
  },
  {
    titulo: 'Pessoas',
    itens: [
      { aba: 'Clientes', titulo: 'Clientes', descricao: 'Proprietários, inquilinos e pastas completas', cor: 2, icone: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' },
      { aba: 'Contatos', titulo: 'Contatos', descricao: 'Condomínio, portaria e prestadores', cor: 5, icone: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM3 21v-1a6 6 0 0 1 6-6h1M16 4a4 4 0 0 1 0 7M21 21v-1a6 6 0 0 0-3-5.2' },
      { aba: 'Gerenciador de acessos', titulo: 'Acessos', descricao: 'Convites e permissões', cor: 4, icone: 'M15 10a5 5 0 1 0 3.6 7.6L21 20v-3h-3v-3h-2.4A5 5 0 0 0 15 10ZM7 10h.01' },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { aba: 'Anexos', titulo: 'Anexos', descricao: 'Pasta completa do imóvel em PDF', cor: 6, icone: 'M20 12l-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8L12 4.4a3.7 3.7 0 0 1 5.2 5.2l-8.2 8.2a1.8 1.8 0 0 1-2.6-2.6l7.4-7.4' },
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
  responsavel_encaminhamento: 'Encaminhado para',
  origem: 'Origem',
  item_numero: 'Item',
  data_registro: 'Registrado em',
  parte_inquilina: 'Parte inquilina',
  parte_proprietario: 'Parte proprietário',
  observacao: 'Observação',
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
  laudo_entrada: 'Laudo de entrada',
  laudo_saida: 'Laudo de saída',
  contestacao: 'Apontamentos pós-entrega/manutenção',
  contestacao_laudo: 'Apontamentos pós-entrega/manutenção',
  registro_administracao: 'Registro da administração',
  proprietario: 'Proprietário',
  proprietario_porto_assistencia: 'Proprietário / assistência Porto',
  condominio_sindico_via_proprietario: 'Condomínio/síndico via proprietário',
  proprietario_decisao_sem_urgencia: 'Decisão do proprietário (sem urgência)',
  somente_registro: 'Somente registro',
  porto: 'Porto',
  sindico: 'Síndico / condomínio',
  prestador: 'Prestador',
  outro: 'Outro',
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
  aguardando_assinatura: 'Aguardando assinatura',
  assinado: 'Assinado',
  contestado: 'Com apontamentos',
  concluido: 'Concluído',
  nao_recebida: 'Não recebida',
  recebida: 'Recebida',
  respondida: 'Respondida',
  encerrada: 'Encerrada',
  nao_receber: 'Não receber',
  registrado: 'Registrado',
  aguardando_agendamento: 'Aguardando agendamento',
  agendado: 'Agendado',
  em_andamento: 'Em andamento',
  em_execucao: 'Em execução',
  aguardando_peca_retorno: 'Aguardando peça/retorno',
}

const ROTULO_MOMENTO: Record<string, string> = {
  antes: 'Antes do vencimento',
  dia: 'No dia do vencimento',
  depois: 'Depois do vencimento',
  manual: 'Manual (hoje)',
  teste: 'Teste',
}

const COLUNAS_VALOR = new Set(['aluguel', 'condominio', 'iptu_mensal', 'valor', 'valor_total', 'bruto', 'taxa_valor', 'liquido', 'caucao_valor', 'parte_inquilina', 'parte_proprietario'])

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
  if (coluna === 'responsavel_encaminhamento' || coluna === 'origem') return ROTULO_TIPO_GERAL[String(valor)] ?? String(valor)
  if (coluna === 'contrato_id') {
    const s = String(valor)
    return s.startsWith('Contrato') ? s : `Contrato ${s}`
  }
  if (coluna === 'competencia' && /^\d{4}-\d{2}$/.test(String(valor))) {
    const [ano, mes] = String(valor).split('-').map(Number)
    return new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '')
  }
  if (coluna === 'inicio' || coluna === 'fim' || coluna === 'vencimento' || coluna === 'pago_em' || coluna === 'data_registro' || coluna === 'data_vistoria' || coluna === 'data_assinatura' || coluna === 'prazo_contestacao' || coluna === 'contestacao_recebida_em' || coluna === 'data_direcionamento' || coluna === 'data_abertura_externa' || coluna === 'data_proximo_passo') return formatarData(valor)
  if (coluna === 'created_at' || coluna === 'ultimo_acesso' || coluna === 'data_agendamento' || coluna === 'data_evento') return formatarDataHora(valor)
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

function Tabela({ linhas, colunas, vazio, acoes, cartoesMobile = false }: { linhas: Row[]; colunas: string[]; vazio?: string; acoes?: (linha: Row) => ReactNode; cartoesMobile?: boolean }) {
  const [aberto, setAberto] = useState('')
  if (!linhas.length) return <p className="muted">{vazio ?? 'Nenhum registro.'}</p>
  const celula = (l: Row, c: string) => (
    c === 'status' ? <StatusBadge valor={String(l[c])} rotulo={formatarCelula(c, l[c])} />
      : c === 'ativo' ? <StatusBadge valor={l[c] ? 'ativo' : 'inativo'} rotulo={formatarCelula(c, l[c])} />
      : formatarCelula(c, l[c])
  )
  return (
    <>
    {cartoesMobile && (
      <div className="cartoes-mobile" aria-label="Lista em cartões">
        {linhas.map((l, i) => {
          const chave = String(l.id ?? l.protocolo ?? i)
          const expandido = aberto === chave
          const resumo = colunas.slice(0, 4)
          const detalhes = colunas.slice(4)
          return (
            <article key={chave} className="cartao-linha">
              <button type="button" className="cartao-linha-resumo" aria-expanded={expandido}
                onClick={() => setAberto(expandido ? '' : chave)}>
                <span className="cartao-linha-texto">
                  {resumo.map((c) => <span key={c}><small>{ROTULO_COLUNA[c] ?? c.replace(/_/g, ' ')}</small><strong>{celula(l, c)}</strong></span>)}
                </span>
                <span aria-hidden="true">{expandido ? '▴' : '▾'}</span>
              </button>
              {expandido && (
                <div className="cartao-linha-detalhe">
                  {detalhes.map((c) => (
                    <p key={c}><span>{ROTULO_COLUNA[c] ?? c.replace(/_/g, ' ')}</span><strong>{celula(l, c)}</strong></p>
                  ))}
                  {acoes && <div className="acao-linha cartao-linha-acoes">{acoes(l)}</div>}
                </div>
              )}
            </article>
          )
        })}
      </div>
    )}
    <div className={`table-wrap${cartoesMobile ? ' table-desktop' : ''}`}>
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
    </>
  )
}

function mesesIptu(valor: unknown): number[] {
  const meses = Array.isArray(valor)
    ? valor.map(Number)
    : String(valor ?? '').split(/[^0-9]+/).filter(Boolean).map(Number)
  const validos = [...new Set(meses.filter((m) => m >= 1 && m <= 12))].sort((a, b) => a - b)
  return validos.length ? validos : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
}

function rotuloMesesIptu(valor: unknown): string {
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  return mesesIptu(valor).map((m) => nomes[m - 1]).join(', ')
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
  condominio_dia_vencimento: number
  iptu_mensal: number
  iptu_meses: string
  cep: string
  area_privativa: number
  vagas_garagem: number
  quartos: number
  matricula: string
  observacao: string
}

const IMOVEL_VAZIO: NovoImovel = {
  titulo: '', tipo: 'apartamento', endereco: '', bairro: '', cidade: 'Jundiaí',
  proprietario_nome: '', aluguel: 0, condominio: 0, condominio_dia_vencimento: 10,
  iptu_mensal: 0, iptu_meses: '1,2,3,4,5,6,7,8,9,10,11,12', cep: '',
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
  condominio_defasagem_meses: number
  condominio_metodo: MetodoCondominio
  observacao: string
}

const CONTRATO_VAZIO: NovoContrato = {
  imovel_id: '', tipo: 'locacao', ativo: false, inquilino_nome: '', inquilino_email: '', inquilino_contato: '',
  locador_nome: '', inicio: '', fim: '', dia_vencimento: 12, aluguel: 0,
  indice: 'ipca', garantia: 'caucao', caucao_valor: 0, taxa_admin_pct: 10,
  taxa_a_partir_do_aluguel: 2, lembretes_ativos: false, condominio_defasagem_meses: 0, condominio_metodo: 'ciclo_proporcional', observacao: '',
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

const DESTINOS_ACOMPANHAMENTO = [
  { valor: '', rotulo: 'Ainda vou direcionar' },
  ...DESTINOS_BASE,
] as const

export default function Admin({ perfil, onSair }: { perfil: Profile; onSair: () => void }) {
  const confirmarAcao = useConfirmacao()
  const [aba, setAbaState] = useState<Aba>(() => abaDaUrl())
  const [clienteSelecionado, setClienteSelecionado] = useState(() => clienteDaUrl())
  const [buscaGlobal, setBuscaGlobal] = useState('')
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [instalarPrompt, setInstalarPrompt] = useState<Event | null>(null)
  const [caucaoParcelas, setCaucaoParcelas] = useState<Row[]>([])
  const [caucaoPronta, setCaucaoPronta] = useState(false)
  const [assinaturaEditandoId, setAssinaturaEditandoId] = useState<number | null>(null)
  const [assinaturaForm, setAssinaturaForm] = useState({ assinatura_status: 'assinado', assinantes: '', assinatura_data: '', assinatura_plataforma: '', assinatura_observacao: '' })
  const [caucaoForm, setCaucaoForm] = useState({ id: 0, contrato_id: 0, descricao: 'Parcela da caução', valor: 0, data_prevista: '', data_deposito: '', status: 'prevista', comprovante_anexo_id: '', comprovante_descricao: '', observacao: '' })

  function atualizarUrl(novaAba: Aba, cliente = clienteSelecionado, substituir = false) {
    try {
      const url = new URL(window.location.href)
      if (novaAba === 'Visão Geral') url.searchParams.delete('aba')
      else url.searchParams.set('aba', SLUG_ABA[novaAba])
      if (novaAba === 'Clientes' && cliente) url.searchParams.set('cliente', cliente)
      else url.searchParams.delete('cliente')
      const destino = `${url.pathname}${url.search}${url.hash}`
      if (destino !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        if (substituir) window.history.replaceState({ aba: novaAba, cliente }, '', destino)
        else window.history.pushState({ aba: novaAba, cliente }, '', destino)
      }
    } catch { /* URL é apoio de navegação; nunca trava a tela */ }
  }
  function setAba(novaAba: Aba) {
    setAbaState(novaAba)
    atualizarUrl(novaAba, novaAba === 'Clientes' ? clienteSelecionado : '')
  }
  function selecionarCliente(chave: string) {
    setClienteSelecionado(chave)
    setAbaState('Clientes')
    atualizarUrl('Clientes', chave)
  }
  const [naoLidas, setNaoLidas] = useState(0)
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [cobrancas, setCobrancas] = useState<Row[]>([])
  const [boletos, setBoletos] = useState<Row[]>([])
  const [chamados, setChamados] = useState<Row[]>([])
  const [chamadoMensagens, setChamadoMensagens] = useState<Row[]>([])
  const [acompanhamentoPronto, setAcompanhamentoPronto] = useState(false)
  const [consumo, setConsumo] = useState<Row[]>([])
  const [acessos, setAcessos] = useState<Row[]>([])
  const [convites, setConvites] = useState<Convite[]>([])
  const [auditoria, setAuditoria] = useState<Row[]>([])
  const [seguros, setSeguros] = useState<Row[]>([])
  const [laudos, setLaudos] = useState<Row[]>([])
  const [laudosProntos, setLaudosProntos] = useState(false)
  const [documentosFinanceiros, setDocumentosFinanceiros] = useState<Row[]>([])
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
  const [menuNovoAberto, setMenuNovoAberto] = useState(false)
  const [pendenciasLimite, setPendenciasLimite] = useState(12)
  const [filtroImovelDash, setFiltroImovelDash] = useState('todos')
  const [filtroCorDash, setFiltroCorDash] = useState<'todos'|'manutencao'|'aguardando'|'atrasado'|'concluido'>('todos')
  const [filtroUrgenciaDash, setFiltroUrgenciaDash] = useState<'todas'|'urgente_alta'|'media'|'baixa'>('todas')
  const [gruposDashAbertos, setGruposDashAbertos] = useState<Record<string, boolean>>({})
  const [limitesGrupoDash, setLimitesGrupoDash] = useState<Record<string, number>>({})
  const [pendenciaAberta, setPendenciaAberta] = useState('')
  const [pendenciasExpandidas, setPendenciasExpandidas] = useState(true)
  const [filtroPendencias, setFiltroPendencias] = useState<'todas' | 'manutencao' | 'registro'>('todas')
  const [resumoExpandido, setResumoExpandido] = useState(false)
  const [railExpandido, setRailExpandido] = useState(true)
  const [previsaoExpandida, setPrevisaoExpandida] = useState(true)
  const [preferenciasPendencias, setPreferenciasPendencias] = useState<Row[]>([])
  const [pendenciasProntas, setPendenciasProntas] = useState(false)
  const [horaAtual] = useState(() => new Date().getHours())

  function limparMensagens() { setMsg(''); setErro('') }

  async function carregar() {
    const [i, c, co, b, ch, cs, au, cfg, cr, rp, ev] = await Promise.all([
      supabase.from('imoveis').select('*').order('id'),
      supabase.from('contratos').select('*').order('id'),
      supabase.from('cobrancas').select('*').order('vencimento'),
      supabase.from('boletos').select('*').order('id'),
      supabase.from('chamados').select('*').order('id'),
      supabase.from('contas_consumo').select('*').order('id'),
      supabase.from('auditoria').select('*').order('id', { ascending: false }).limit(500),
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
    // Laudos de vistoria (migration 0015): entrada e saída separados.
    try {
      const ld = await supabase.from('laudos_vistoria').select('*').order('contrato_id').order('tipo')
      if (!ld.error) { setLaudos((ld.data ?? []) as Row[]); setLaudosProntos(true) }
      else { setLaudos([]); setLaudosProntos(false) }
    } catch { setLaudos([]); setLaudosProntos(false) }
    try {
      const cm = await supabase.from('chamado_mensagens').select('*').order('created_at')
      if (!cm.error) { setChamadoMensagens((cm.data ?? []) as Row[]); setAcompanhamentoPronto(true) }
    } catch { setChamadoMensagens([]) }
    try {
      const df = await supabase.from('documentos_financeiros').select('*').order('data')
      if (!df.error) setDocumentosFinanceiros((df.data ?? []) as Row[])
    } catch { setDocumentosFinanceiros([]) }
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
      const cp = await supabase.from('caucao_parcelas').select('*').order('data_prevista').order('id')
      if (!cp.error) { setCaucaoParcelas((cp.data ?? []) as Row[]); setCaucaoPronta(true) }
      else { setCaucaoParcelas([]); setCaucaoPronta(false) }
    } catch { setCaucaoParcelas([]); setCaucaoPronta(false) }
    try {
      const pp = await supabase.from('dashboard_pendencias').select('*')
      if (!pp.error) { setPreferenciasPendencias((pp.data ?? []) as Row[]); setPendenciasProntas(true) }
      else { setPreferenciasPendencias([]); setPendenciasProntas(false) }
    } catch { setPreferenciasPendencias([]); setPendenciasProntas(false) }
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

  useEffect(() => {
    const voltar = () => { setAbaState(abaDaUrl()); setClienteSelecionado(clienteDaUrl()) }
    window.addEventListener('popstate', voltar)
    return () => window.removeEventListener('popstate', voltar)
  }, [])

  useEffect(() => {
    const capturar = (e: Event) => { e.preventDefault(); setInstalarPrompt(e) }
    window.addEventListener('beforeinstallprompt', capturar)
    return () => window.removeEventListener('beforeinstallprompt', capturar)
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
  const [editandoImovelId, setEditandoImovelId] = useState<number | null>(null)

  function editarImovel(i: Row) {
    limparMensagens()
    setEditandoImovelId(Number(i.id))
    setImovel({
      titulo: String(i.titulo ?? ''), tipo: String(i.tipo ?? 'apartamento'),
      endereco: String(i.endereco ?? ''), bairro: String(i.bairro ?? ''),
      cidade: String(i.cidade ?? 'Jundiaí'), proprietario_nome: String(i.proprietario_nome ?? ''),
      aluguel: Number(i.aluguel ?? 0), condominio: Number(i.condominio ?? 0),
      condominio_dia_vencimento: Number(i.condominio_dia_vencimento ?? 10),
      iptu_mensal: Number(i.iptu_mensal ?? 0), iptu_meses: mesesIptu(i.iptu_meses).join(','),
      cep: String(i.cep ?? ''), area_privativa: Number(i.area_privativa ?? 0),
      vagas_garagem: Number(i.vagas_garagem ?? 0), quartos: Number(i.quartos ?? 0),
      matricula: String(i.matricula ?? ''), observacao: String(i.observacao ?? ''),
    })
    document.getElementById('form-imovel')?.scrollIntoView({ behavior: 'smooth' })
  }

  function cancelarEdicaoImovel() {
    setEditandoImovelId(null)
    setImovel(IMOVEL_VAZIO)
  }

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
      condominio_dia_vencimento: Math.min(28, Math.max(1, imovel.condominio_dia_vencimento || 10)),
      iptu_mensal: imovel.iptu_mensal,
      iptu_meses: mesesIptu(imovel.iptu_meses),
      cep: imovel.cep.trim() || null,
      iptu_parcela_a_confirmar: false,
      area_privativa: imovel.area_privativa > 0 ? imovel.area_privativa : null,
      vagas_garagem: imovel.vagas_garagem,
      quartos: imovel.quartos > 0 ? imovel.quartos : null,
      matricula: imovel.matricula.trim() || null,
      observacao: imovel.observacao.trim() || null,
      ...(editandoImovelId ? {} : { status: 'vago' }),
    }
    // O banco pode ainda não ter as colunas novas (migration 0003): se ele
    // recusar uma coluna, tenta de novo sem ela e avisa — nunca trava.
    const ignorados: string[] = []
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const { error } = editandoImovelId
        ? await supabase.from('imoveis').update(payload).eq('id', editandoImovelId)
        : await supabase.from('imoveis').insert(payload)
      if (!error) {
        await registrarAuditoria(editandoImovelId ? 'editar' : 'criar', 'imoveis', editandoImovelId ?? undefined, imovel.titulo)
        setImovel(IMOVEL_VAZIO)
        setEditandoImovelId(null)
        setMsg(
          ignorados.length
            ? `Imóvel salvo. Atenção: os campos ${ignorados.join(', ')} não foram salvos — aplique a migration 0014 no Supabase.`
            : 'Imóvel salvo. Próximo passo: criar ou conferir o contrato na aba Contratos.',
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
  const [editandoContratoId, setEditandoContratoId] = useState<number | null>(null)
  const [editandoContratoStatus, setEditandoContratoStatus] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { localStorage.setItem(CHAVE_RASCUNHO_CONTRATO, JSON.stringify(novoContrato)) } catch { /* sem espaço: ignora */ }
    }, 400)
    return () => window.clearTimeout(t)
  }, [novoContrato])

  function limparContrato() {
    localStorage.removeItem(CHAVE_RASCUNHO_CONTRATO)
    setNovoContrato(CONTRATO_VAZIO)
    setEditandoContratoId(null)
    setEditandoContratoStatus('')
  }

  function editarContrato(c: Row) {
    limparMensagens()
    setEditandoContratoId(Number(c.id))
    setEditandoContratoStatus(String(c.status ?? ''))
    setNovoContrato({
      imovel_id: String(c.imovel_id), tipo: tipoContrato(c), ativo: String(c.status) === 'ativo',
      inquilino_nome: String(c.inquilino_nome ?? ''), inquilino_email: String(c.inquilino_email ?? ''),
      inquilino_contato: String(c.inquilino_contato ?? ''), locador_nome: String(c.locador_nome ?? ''),
      inicio: String(c.inicio ?? '').slice(0, 10), fim: String(c.fim ?? '').slice(0, 10),
      dia_vencimento: Number(c.dia_vencimento ?? 12), aluguel: Number(c.aluguel ?? 0),
      indice: String(c.indice ?? 'ipca'), garantia: String(c.garantia ?? 'caucao'),
      caucao_valor: Number(c.caucao_valor ?? 0), taxa_admin_pct: Number(c.taxa_admin_pct ?? 10),
      taxa_a_partir_do_aluguel: Number(c.taxa_a_partir_do_aluguel ?? 2),
      lembretes_ativos: Boolean(c.lembretes_ativos), condominio_defasagem_meses: Number(c.condominio_defasagem_meses ?? 0), condominio_metodo: metodoCondominioDe(c), observacao: String(c.observacao ?? ''),
    })
    document.getElementById('form-contrato')?.scrollIntoView({ behavior: 'smooth' })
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
  async function inserirContrato(c: NovoContrato, contratosBase: Row[] = contratos): Promise<{ id: number; codigo: string | null } | string> {
    const tipo = c.tipo
    const statusNovo = c.ativo ? 'ativo' : 'aguardando_chaves'
    const sobrepoe = contratosBase.some((ct) => {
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
      lembretes_ativos: c.lembretes_ativos, condominio_defasagem_meses: c.condominio_defasagem_meses, condominio_metodo: c.condominio_metodo,
      observacao: c.observacao.trim() || null,
      status: statusNovo,
    }
    // O banco pode ainda não ter a coluna tipo (migration 0008): se ele
    // recusar a coluna, tenta de novo sem ela e avisa — nunca trava.
    let semTipo = false
    for (let tentativa = 0; tentativa < 4; tentativa++) {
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
      const coluna = colunaInexistente(error)
      if (coluna && coluna in payload && ['tipo','condominio_defasagem_meses','condominio_metodo'].includes(coluna)) {
        delete payload[coluna]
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
    if (editandoContratoId) {
      const sobrepoe = contratos.some((ct) => Number(ct.id) !== editandoContratoId
        && Number(ct.imovel_id) === Number(c.imovel_id)
        && ['ativo', 'aguardando_chaves'].includes(String(ct.status))
        && tipoContrato(ct) === c.tipo
        && c.inicio <= String(ct.fim) && c.fim >= String(ct.inicio))
      if (sobrepoe) return setErro(`Este imóvel já tem outro contrato de ${rotuloTipoContrato(c.tipo)} nesse período.`)
      const statusFinal = editandoContratoStatus === 'encerrado' ? 'encerrado' : c.ativo ? 'ativo' : 'aguardando_chaves'
      const atual = contratos.find((ct) => Number(ct.id) === editandoContratoId)
      let codigo = String(atual?.codigo_portal ?? '') || null
      if (statusFinal === 'ativo' && c.tipo === 'locacao' && !codigo) {
        codigo = await gerarCodigoPortalUnico()
        if (!codigo) return setErro('Não consegui gerar o código do portal. Tente de novo.')
      }
      const payloadEdicao: Record<string, unknown> = {
        imovel_id: Number(c.imovel_id), tipo: c.tipo,
        inquilino_nome: c.inquilino_nome.trim(), inquilino_email: c.inquilino_email.trim() || null,
        inquilino_contato: c.inquilino_contato.trim() || null, locador_nome: c.locador_nome.trim(),
        inicio: c.inicio, fim: c.fim, dia_vencimento: c.dia_vencimento, aluguel: c.aluguel,
        indice: c.indice, garantia: c.garantia, caucao_valor: c.caucao_valor,
        taxa_admin_pct: c.taxa_admin_pct, taxa_a_partir_do_aluguel: c.taxa_a_partir_do_aluguel,
        lembretes_ativos: c.lembretes_ativos, condominio_defasagem_meses: c.condominio_defasagem_meses, condominio_metodo: c.condominio_metodo, observacao: c.observacao.trim() || null,
        status: statusFinal, codigo_portal: codigo,
      }
      let { error } = await supabase.from('contratos').update(payloadEdicao).eq('id', editandoContratoId)
      if (error && /condominio_defasagem_meses|condominio_metodo|column|schema cache/i.test(error.message)) {
        delete payloadEdicao.condominio_defasagem_meses
        delete payloadEdicao.condominio_metodo
        ;({ error } = await supabase.from('contratos').update(payloadEdicao).eq('id', editandoContratoId))
      }
      if (error) return setErro(erroAmigavel(error, 'Não consegui salvar as alterações do contrato.'))
      if (c.tipo === 'locacao' && statusFinal === 'ativo') {
        await supabase.from('imoveis').update({ status: 'alugado' }).eq('id', Number(c.imovel_id))
      }
      await registrarAuditoria('editar', 'contratos', editandoContratoId, `${rotuloTipoContrato(c.tipo)} — ${c.inquilino_nome.trim()}`)
      limparContrato()
      setMsg('Contrato atualizado. Nenhum envio foi ativado por esta edição.')
      carregar()
      return
    }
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
    const confirmado = await confirmarAcao(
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
    const confirmado = await confirmarAcao(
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

  // Exclusão total pedida por Lucas: contrato e imóvel podem ser excluídos
  // mesmo com vínculos, mas só após confirmação forte listando o impacto.
  // Anexos e apólices são preservados e apenas desvinculados; registros
  // operacionais do contrato saem junto. Nada é enviado a ninguém.
  async function excluirContrato(c: Row) {
    const id = Number(c.id)
    const cob = cobrancas.filter((x) => Number(x.contrato_id) === id).length
    const rep = repasses.filter((x) => Number(x.contrato_id) === id).length
    const cha = chamados.filter((x) => Number(x.contrato_id) === id).length
    const con = consumo.filter((x) => Number(x.contrato_id) === id).length
    const ane = anexos.filter((x) => Number(x.contrato_id) === id).length
    const seg = seguros.filter((x) => Number(x.contrato_id) === id).length
    const texto = [
      `Excluir DEFINITIVAMENTE o contrato de ${rotuloTipoContrato(tipoContrato(c)).toLowerCase()} de ${String(c.inquilino_nome)}?`,
      '',
      `Saem junto: ${cob} cobrança(s), ${rep} demonstrativo(s), ${cha} chamado(s) e ${con} conta(s) de consumo.`,
      `${ane} anexo(s) e ${seg} apólice(s) serão preservados, apenas desvinculados.`,
      'Convites, tarefas e contatos vinculados também perdem o vínculo.',
      '',
      'Essa ação não pode ser desfeita. Para confirmar, digite EXCLUIR.',
    ].join('\n')
    if (!(await confirmarAcao({ titulo: 'Exclusão definitiva', mensagem: texto, confirmar: 'Excluir', perigo: true, textoDigitado: 'EXCLUIR' }))) return
    limparMensagens()
    try {
      const idsCobrancas = cobrancas.filter((x) => Number(x.contrato_id) === id).map((x) => Number(x.id))
      if (idsCobrancas.length) {
        const { error } = await supabase.from('boletos').delete().in('cobranca_id', idsCobrancas)
        if (error) throw error
      }
      // Tabelas operacionais: apaga antes do contrato para funcionar também
      // se a migration 0014 ainda não tiver trocado as FKs para cascade.
      for (const tabela of ['documentos_financeiros', 'cobrancas', 'repasses', 'chamados', 'contas_consumo']) {
        const { error } = await supabase.from(tabela).delete().eq('contrato_id', id)
        if (error && !/does not exist|Could not find the table/i.test(error.message)) throw error
      }
      const { error } = await supabase.from('contratos').delete().eq('id', id)
      if (error) throw error
      const outraLocacaoAtiva = contratos.some((ct) => Number(ct.id) !== id
        && Number(ct.imovel_id) === Number(c.imovel_id)
        && String(ct.status) === 'ativo' && ehLocacao(ct))
      if (ehLocacao(c) && !outraLocacaoAtiva) {
        await supabase.from('imoveis').update({ status: 'vago' }).eq('id', Number(c.imovel_id))
      }
      await registrarAuditoria('excluir', 'contratos', id, `${rotuloTipoContrato(tipoContrato(c))} — ${String(c.inquilino_nome)} — exclusão total confirmada`)
      setMsg('Contrato excluído. Anexos e apólices foram preservados sem vínculo.')
      carregar()
      carregarAnexos()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui excluir o contrato. Se o banco bloquear, aplique a migration 0014.'))
    }
  }

  async function excluirImovel(imovelRow: Row) {
    const id = Number(imovelRow.id)
    const titulo = String(imovelRow.titulo)
    const contratosImovel = contratos.filter((ct) => Number(ct.imovel_id) === id)
    const idsContratos = new Set(contratosImovel.map((ct) => Number(ct.id)))
    const cob = cobrancas.filter((x) => idsContratos.has(Number(x.contrato_id))).length
    const ane = anexos.filter((x) => x.contrato_id !== null && idsContratos.has(Number(x.contrato_id))).length
    const seg = seguros.filter((x) => Number(x.imovel_id) === id || (x.contrato_id !== null && idsContratos.has(Number(x.contrato_id)))).length
    const texto = [
      `Excluir DEFINITIVAMENTE o imóvel "${titulo}"?`,
      '',
      `Saem junto: ${contratosImovel.length} contrato(s) e ${cob} cobrança(s), além de demonstrativos, chamados e consumo desses contratos.`,
      `${ane} anexo(s) e ${seg} apólice(s) serão preservados, apenas desvinculados.`,
      'Convites, tarefas e contatos vinculados também perdem o vínculo.',
      '',
      'Essa ação não pode ser desfeita. Para confirmar, digite EXCLUIR.',
    ].join('\n')
    if (!(await confirmarAcao({ titulo: 'Exclusão definitiva', mensagem: texto, confirmar: 'Excluir', perigo: true, textoDigitado: 'EXCLUIR' }))) return
    limparMensagens()
    try {
      const idsCobrancas = cobrancas
        .filter((x) => idsContratos.has(Number(x.contrato_id)))
        .map((x) => Number(x.id))
      if (idsCobrancas.length) {
        const { error } = await supabase.from('boletos').delete().in('cobranca_id', idsCobrancas)
        if (error) throw error
      }
      for (const contrato of contratosImovel) {
        const cid = Number(contrato.id)
        for (const tabela of ['documentos_financeiros', 'cobrancas', 'repasses', 'chamados', 'contas_consumo']) {
          const { error } = await supabase.from(tabela).delete().eq('contrato_id', cid)
          if (error && !/does not exist|Could not find the table/i.test(error.message)) throw error
        }
      }
      if (contratosImovel.length) {
        const { error } = await supabase.from('contratos').delete().eq('imovel_id', id)
        if (error) throw error
      }
      const { error } = await supabase.from('imoveis').delete().eq('id', id)
      if (error) throw error
      await registrarAuditoria('excluir', 'imoveis', id, `${titulo} — exclusão total com ${contratosImovel.length} contrato(s)`)
      setMsg(`Imóvel excluído: ${titulo}. Anexos e apólices foram preservados sem vínculo.`)
      carregar()
      carregarAnexos()
    } catch (err) {
      setErro(erroAmigavel(err, 'Não consegui excluir o imóvel. Se o banco bloquear, aplique a migration 0014.'))
    }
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
    if (!await confirmarAcao(`Reajustar o aluguel de ${formatarReais(antigo)} para ${formatarReais(novo)} (IPCA ${reajusteIpca}%)? As próximas cobranças já saem com o valor novo.`)) return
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
      // IPTU: só nos meses configurados no imóvel (Ap 307: fev–nov).
      const mesCompetencia = Number(competencia.slice(5, 7))
      if (imovel && !imovel.iptu_parcela_a_confirmar && Number(imovel.iptu_mensal) > 0
        && mesesIptu(imovel.iptu_meses).includes(mesCompetencia)) {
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
    if (!await confirmarAcao(`Cancelar a cobrança "${String(c.descricao)}" de ${formatarReais(Number(c.valor))}? Ela não poderá ser cobrada depois.`)) return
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
    if (!await confirmarAcao(`Confirmar que a taxa de ${formatarReais(Number(r.taxa_valor))} (${String(r.competencia)}) foi recebida do locador?`)) return
    limparMensagens()
    const { error } = await supabase.from('repasses').update({ pago_em: hojeISO() }).eq('id', Number(r.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui marcar a taxa como recebida.'))
    await registrarAuditoria('baixa', 'repasses', Number(r.id), `Taxa recebida: ${formatarReais(Number(r.taxa_valor))}`)
    setMsg('Taxa marcada como recebida.')
    carregar()
  }

  // --- Gerar Pix direto ao proprietário; não existe boleto bancário ---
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
        cidade: pixForm.cidade, pix_copia_cola: codigo, linha_digitavel_simulada: null,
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
  const [novaConta, setNovaConta] = useState({ contrato_id: '', tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO(), status: 'pendente', parte_inquilina: 0, parte_proprietario: 0, observacao: '' })
  const [editandoContaId, setEditandoContaId] = useState<number | null>(null)
  async function registrarContaConsumo(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!novaConta.contrato_id) return setErro('Escolha o contrato da conta de consumo.')
    if (!(novaConta.valor_total > 0)) return setErro('Informe o valor total da conta.')
    const payload: Record<string, unknown> = {
      contrato_id: Number(novaConta.contrato_id),
      tipo: novaConta.tipo,
      concessionaria: novaConta.concessionaria.trim() || null,
      leitura_anterior: novaConta.leitura_anterior || null,
      leitura_atual: novaConta.leitura_atual || null,
      valor_total: novaConta.valor_total,
      competencia: novaConta.vencimento.slice(0, 7),
      vencimento: novaConta.vencimento,
      status: novaConta.status,
      parte_inquilina: novaConta.parte_inquilina || null,
      parte_proprietario: novaConta.parte_proprietario || null,
      observacao: novaConta.observacao.trim() || null,
    }
    let resultado = editandoContaId
      ? await supabase.from('contas_consumo').update(payload).eq('id', editandoContaId).select('id').single()
      : await supabase.from('contas_consumo').insert(payload).select('id').single()
    if (resultado.error && /observacao|parte_inquilina|parte_proprietario|nao_receber|schema cache|check/i.test(resultado.error.message)) {
      const { observacao: _o, parte_inquilina: _pi, parte_proprietario: _pp, ...semNovos } = payload
      if (semNovos.status === 'nao_receber') semNovos.status = 'pendente'
      resultado = editandoContaId
        ? await supabase.from('contas_consumo').update(semNovos).eq('id', editandoContaId).select('id').single()
        : await supabase.from('contas_consumo').insert(semNovos).select('id').single()
      if (!resultado.error) setMsg('Conta salva sem os campos novos — rode a migration 0015 para observação, divisão e status não receber.')
    }
    if (resultado.error) return setErro(erroAmigavel(resultado.error, 'Não consegui registrar a conta de consumo.'))
    await registrarAuditoria(editandoContaId ? 'editar' : 'criar', 'contas_consumo',
      (resultado.data as { id?: number } | null)?.id, `${novaConta.tipo} — ${formatarReais(novaConta.valor_total)} — ${novaConta.status}`)
    setMsg(editandoContaId ? 'Conta atualizada. Nada foi enviado.' : 'Conta de consumo registrada. Nada foi enviado.')
    setEditandoContaId(null)
    setNovaConta({ contrato_id: '', tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO(), status: 'pendente', parte_inquilina: 0, parte_proprietario: 0, observacao: '' })
    carregar()
  }

  function editarContaConsumo(c: Row) {
    limparMensagens()
    setEditandoContaId(Number(c.id))
    setNovaConta({
      contrato_id: String(c.contrato_id ?? ''), tipo: String(c.tipo ?? 'luz'),
      concessionaria: String(c.concessionaria ?? ''),
      leitura_anterior: Number(c.leitura_anterior ?? 0), leitura_atual: Number(c.leitura_atual ?? 0),
      valor_total: Number(c.valor_total ?? 0), vencimento: String(c.vencimento ?? hojeISO()).slice(0, 10),
      status: String(c.status ?? 'pendente'),
      parte_inquilina: Number(c.parte_inquilina ?? 0), parte_proprietario: Number(c.parte_proprietario ?? 0),
      observacao: String(c.observacao ?? ''),
    })
    document.getElementById('form-conta-consumo')?.scrollIntoView({ behavior: 'smooth' })
  }

  async function excluirContaConsumo(c: Row) {
    if (!await confirmarAcao(`Excluir a conta ${String(c.tipo)} ${String(c.competencia ?? '')} de ${formatarReais(Number(c.valor_total ?? 0))}?`)) return
    limparMensagens()
    const { error } = await supabase.from('contas_consumo').delete().eq('id', Number(c.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui excluir a conta.'))
    await registrarAuditoria('excluir', 'contas_consumo', Number(c.id), `${String(c.tipo)} ${String(c.competencia ?? '')}`)
    setMsg('Conta excluída.')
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
  const [novaDemanda, setNovaDemanda] = useState({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '', prioridade: 'media', responsavel_lei: '', responsavel_encaminhamento: '', destino_acompanhamento: '', data_direcionamento: '', protocolo_externo: '', data_abertura_externa: '', data_agendamento: '', data_agendamento_fim: '', prestador_nome: '', prestador_identificacao: '', contato_responsavel: '', observacao_acompanhamento: '', status_acompanhamento: 'registrado', proximo_passo: '', data_proximo_passo: '' })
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
    const payloadDemanda: Record<string, unknown> = {
      contrato_id: Number(novaDemanda.contrato_id),
      protocolo,
      tipo: novaDemanda.tipo,
      titulo: novaDemanda.titulo.trim(),
      descricao: novaDemanda.descricao.trim(),
      prioridade: novaDemanda.prioridade,
      status: novaDemanda.responsavel_encaminhamento ? 'direcionado' : 'aberto',
      responsavel_lei: novaDemanda.responsavel_lei || null,
      origem: 'registro_administracao',
      responsavel_encaminhamento: novaDemanda.responsavel_encaminhamento || null,
      data_registro: hojeISO(),
      destino_acompanhamento: novaDemanda.destino_acompanhamento || null,
      data_direcionamento: novaDemanda.data_direcionamento || null,
      protocolo_externo: novaDemanda.protocolo_externo.trim() || null,
      data_abertura_externa: novaDemanda.data_abertura_externa || null,
      data_agendamento: novaDemanda.data_agendamento ? new Date(novaDemanda.data_agendamento).toISOString() : null,
      contato_responsavel: novaDemanda.contato_responsavel.trim() || null,
      observacao_acompanhamento: novaDemanda.observacao_acompanhamento.trim() || null,
      status_acompanhamento: novaDemanda.status_acompanhamento,
      proximo_passo: novaDemanda.proximo_passo.trim() || null,
      data_proximo_passo: novaDemanda.data_proximo_passo || null,
    }
    let { data: criado, error } = await supabase.from('chamados').insert(payloadDemanda).select('id').single()
    if (error && /column|schema cache/i.test(error.message)) {
      const semNovos = { ...payloadDemanda }
      for (const campo of ['origem','responsavel_encaminhamento','data_registro','destino_acompanhamento','data_direcionamento','protocolo_externo','data_abertura_externa','data_agendamento','contato_responsavel','observacao_acompanhamento','status_acompanhamento','proximo_passo','data_proximo_passo']) delete semNovos[campo]
      ;({ data: criado, error } = await supabase.from('chamados').insert(semNovos).select('id').single())
      if (!error) setErro('Chamado criado, mas rode a migration 0019 para guardar o acompanhamento completo.')
    }
    if (error) return setErro(erroAmigavel(error, 'Não consegui registrar a demanda.'))
    await registrarAuditoria('criar', 'chamados', (criado as { id?: number } | null)?.id, `${protocolo} — ${novaDemanda.titulo.trim()}`)
    setMsg(`Demanda registrada! Protocolo ${protocolo}.${novaDemanda.responsavel_lei ? '' : ' Classifique de quem é a responsabilidade (locador ou inquilino) na aba Chamados.'}`)
    setNovaDemanda({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '', prioridade: 'media', responsavel_lei: '', responsavel_encaminhamento: '', destino_acompanhamento: '', data_direcionamento: '', protocolo_externo: '', data_abertura_externa: '', data_agendamento: '', data_agendamento_fim: '', prestador_nome: '', prestador_identificacao: '', contato_responsavel: '', observacao_acompanhamento: '', status_acompanhamento: 'registrado', proximo_passo: '', data_proximo_passo: '' })
    carregar()
  }

  const [chamadoAbertoId, setChamadoAbertoId] = useState<number | null>(null)
  const [respondendo, setRespondendo] = useState<Row | null>(null)
  const [respostaTexto, setRespostaTexto] = useState('')
  const [respostaStatus, setRespostaStatus] = useState('registrado')
  const [respostaResponsavel, setRespostaResponsavel] = useState('')
  const respostaRef = useRef<HTMLTextAreaElement | null>(null)
  const [acompanhando, setAcompanhando] = useState<Row | null>(null)
  const [acompForm, setAcompForm] = useState({ responsavel_lei: '', destino_acompanhamento: '', data_direcionamento: '', protocolo_externo: '', data_abertura_externa: '', data_agendamento: '', data_agendamento_fim: '', prestador_nome: '', prestador_identificacao: '', contato_responsavel: '', observacao_acompanhamento: '', status_acompanhamento: 'registrado', proximo_passo: '', data_proximo_passo: '' })
  const [atualizacaoTexto, setAtualizacaoTexto] = useState('')
  const [atualizacaoData, setAtualizacaoData] = useState('')
  const acompRef = useRef<HTMLDivElement | null>(null)

  function abrirResponder(c: Row) {
    setChamadoAbertoId(Number(c.id)); setAcompanhando(null); setRespondendo(c)
    setRespostaTexto(''); setRespostaStatus(statusAcompanhamentoDe(c)); setRespostaResponsavel('')
    window.setTimeout(() => { respostaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); respostaRef.current?.focus({ preventScroll: true }) }, 60)
  }
  function abrirAcompanhamento(c: Row) {
    setChamadoAbertoId(Number(c.id)); setRespondendo(null); setAcompanhando(c)
    const local = (v: unknown) => {
      if (!v) return ''
      const d = new Date(String(v)); if (Number.isNaN(d.getTime())) return ''
      const pad = (n: number) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    }
    setAcompForm({
      responsavel_lei: String(c.responsavel_lei ?? ''),
      destino_acompanhamento: String(c.destino_acompanhamento ?? ''), data_direcionamento: String(c.data_direcionamento ?? '').slice(0, 10),
      protocolo_externo: String(c.protocolo_externo ?? ''), data_abertura_externa: String(c.data_abertura_externa ?? '').slice(0, 10),
      data_agendamento: local(c.data_agendamento), data_agendamento_fim: local(c.data_agendamento_fim), prestador_nome: String(c.prestador_nome ?? ''), prestador_identificacao: String(c.prestador_identificacao ?? ''), contato_responsavel: String(c.contato_responsavel ?? ''),
      observacao_acompanhamento: String(c.observacao_acompanhamento ?? ''), status_acompanhamento: statusAcompanhamentoDe(c),
      proximo_passo: String(c.proximo_passo ?? ''), data_proximo_passo: String(c.data_proximo_passo ?? '').slice(0, 10),
    })
    setAtualizacaoTexto(''); setAtualizacaoData('')
    window.setTimeout(() => acompRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  async function registrarTimeline(chamadoId: number, mensagem: string, status: string, tipo: string, dataEvento = '') {
    const payload: Record<string, unknown> = { chamado_id: chamadoId, autor_id: perfil.id, autor_nome: perfil.nome, mensagem, tipo_evento: tipo, status_acompanhamento: status, data_evento: dataEvento ? new Date(dataEvento).toISOString() : new Date().toISOString() }
    let { error } = await supabase.from('chamado_mensagens').insert(payload)
    if (error && /column|schema cache|check constraint/i.test(error.message)) {
      ;({ error } = await supabase.from('chamado_mensagens').insert({ chamado_id: chamadoId, autor_id: perfil.id, autor_nome: perfil.nome, mensagem }))
    }
    return error
  }
  async function enviarResposta(e: React.FormEvent) {
    e.preventDefault(); if (!respondendo) return; limparMensagens()
    if (!respostaTexto.trim()) return setErro('Escreva a resposta ao chamado.')
    const erroMsg = await registrarTimeline(Number(respondendo.id), respostaTexto.trim(), respostaStatus, 'resposta')
    if (erroMsg) return setErro(erroAmigavel(erroMsg, 'Não consegui registrar a resposta.'))
    let { error } = await supabase.from('chamados').update({ status: statusLegadoDe(respostaStatus), status_acompanhamento: respostaStatus, ...(respostaResponsavel ? { responsavel_lei: respostaResponsavel } : {}) }).eq('id', Number(respondendo.id))
    if (error && /status_acompanhamento|column|schema cache|check constraint/i.test(error.message)) {
      ;({ error } = await supabase.from('chamados').update({ status: statusLegadoDe(respostaStatus), ...(respostaResponsavel ? { responsavel_lei: respostaResponsavel } : {}) }).eq('id', Number(respondendo.id)))
    }
    if (error) return setErro(erroAmigavel(error, 'Resposta salva, mas não consegui atualizar o chamado.'))
    await registrarAuditoria('responder', 'chamados', Number(respondendo.id), `${String(respondendo.protocolo)} — ${respostaTexto.trim().slice(0, 80)}`)
    setMsg('Resposta registrada na linha do tempo. Nada foi enviado para ninguém.'); setRespondendo(null); setRespostaTexto(''); carregar()
  }
  async function salvarAcompanhamento(e: React.FormEvent) {
    e.preventDefault(); if (!acompanhando) return; limparMensagens()
    if (acompForm.data_agendamento && acompForm.data_agendamento_fim && acompForm.data_agendamento_fim < acompForm.data_agendamento) {
      return setErro('O fim da janela precisa ser depois do início do agendamento.')
    }
    const payload: Record<string, unknown> = {
      responsavel_lei: acompForm.responsavel_lei || null,
      destino_acompanhamento: acompForm.destino_acompanhamento || null,
      data_direcionamento: acompForm.data_direcionamento || null,
      protocolo_externo: acompForm.protocolo_externo.trim() || null,
      data_abertura_externa: acompForm.data_abertura_externa || null,
      data_agendamento: acompForm.data_agendamento ? new Date(acompForm.data_agendamento).toISOString() : null,
      data_agendamento_fim: acompForm.data_agendamento_fim ? new Date(acompForm.data_agendamento_fim).toISOString() : null,
      prestador_nome: acompForm.prestador_nome.trim() || null,
      prestador_identificacao: acompForm.prestador_identificacao.trim() || null,
      contato_responsavel: acompForm.contato_responsavel.trim() || null,
      observacao_acompanhamento: acompForm.observacao_acompanhamento.trim() || null,
      status_acompanhamento: acompForm.status_acompanhamento,
      status: statusLegadoDe(acompForm.status_acompanhamento),
      proximo_passo: acompForm.proximo_passo.trim() || null,
      data_proximo_passo: acompForm.data_proximo_passo || null,
      updated_at: new Date().toISOString(),
    }
    let { error } = await supabase.from('chamados').update(payload).eq('id', Number(acompanhando.id))
    if (error && /data_agendamento_fim|prestador_nome|prestador_identificacao/i.test(error.message)) {
      const semNovos = { ...payload }
      delete semNovos.data_agendamento_fim
      delete semNovos.prestador_nome
      delete semNovos.prestador_identificacao
      ;({ error } = await supabase.from('chamados').update(semNovos).eq('id', Number(acompanhando.id)))
      if (!error) setErro('Acompanhamento salvo sem janela/prestador estruturados — aplique a migration 0023 para guardar esses campos.')
    }
    if (error) return setErro(/column|schema cache/i.test(error.message) ? 'Rode as migrations 0019 e 0023 no Supabase para salvar protocolo, janela, prestador e acompanhamento.' : /check constraint/i.test(error.message) ? 'Rode as migrations 0020 e 0023 no Supabase para aceitar o status “Em andamento” e a janela.' : erroAmigavel(error, 'Não consegui salvar o acompanhamento.'))
    const destino = DESTINOS_ACOMPANHAMENTO.find((d) => d.valor === acompForm.destino_acompanhamento)?.rotulo
    const partes = [`Status: ${ROTULO_STATUS[acompForm.status_acompanhamento] ?? acompForm.status_acompanhamento}`]
    if (acompForm.responsavel_lei !== String(acompanhando.responsavel_lei ?? '')) partes.push(`Responsabilidade: ${acompForm.responsavel_lei === 'locador' ? 'locador' : acompForm.responsavel_lei === 'locatario' ? 'inquilino(a)' : 'a classificar'}`)
    if (destino && acompForm.destino_acompanhamento) partes.push(`Direcionado para ${destino}${acompForm.data_direcionamento ? ` em ${formatarData(acompForm.data_direcionamento)}` : ''}`)
    if (acompForm.protocolo_externo.trim()) partes.push(`Protocolo externo ${acompForm.protocolo_externo.trim()}${acompForm.data_abertura_externa ? `, aberto em ${formatarData(acompForm.data_abertura_externa)}` : ''}`)
    if (acompForm.data_agendamento) partes.push(`Serviço agendado para ${formatarDataHora(new Date(acompForm.data_agendamento).toISOString())}${acompForm.data_agendamento_fim ? ` até ${formatarDataHora(new Date(acompForm.data_agendamento_fim).toISOString())}` : ''}`)
    if (acompForm.prestador_nome.trim() || acompForm.prestador_identificacao.trim()) partes.push(`Prestador: ${[acompForm.prestador_nome.trim(), acompForm.prestador_identificacao.trim()].filter(Boolean).join(' • ')}`)
    if (atualizacaoTexto.trim()) partes.push(atualizacaoTexto.trim())
    const erroTimeline = await registrarTimeline(Number(acompanhando.id), partes.join('. '), acompForm.status_acompanhamento, 'acompanhamento', atualizacaoData)
    if (erroTimeline) return setErro(erroAmigavel(erroTimeline, 'Acompanhamento salvo, mas não consegui registrar na linha do tempo.'))
    await registrarAuditoria('acompanhar', 'chamados', Number(acompanhando.id), `${String(acompanhando.protocolo)} — ${partes.join('. ').slice(0, 120)}`)
    setMsg('Acompanhamento salvo. Nada foi enviado e nenhum acesso foi gerado.'); setAcompanhando(null); carregar()
  }
  async function fecharChamado(c: Row) {
    if (!await confirmarAcao(`Concluir o chamado ${String(c.protocolo)} — ${String(c.titulo)}?`)) return
    limparMensagens()
    let { error } = await supabase.from('chamados').update({ status: 'fechado', status_acompanhamento: 'concluido' }).eq('id', Number(c.id))
    if (error && /status_acompanhamento|column|schema cache/i.test(error.message)) ({ error } = await supabase.from('chamados').update({ status: 'fechado' }).eq('id', Number(c.id)))
    if (error) return setErro(erroAmigavel(error, 'Não consegui concluir o chamado.'))
    await registrarTimeline(Number(c.id), 'Chamado concluído pela administração.', 'concluido', 'atualizacao')
    await registrarAuditoria('fechar', 'chamados', Number(c.id), String(c.protocolo))
    setMsg('Chamado concluído.'); carregar()
  }

  // --- Laudos de vistoria: entrada e saída em campinhos separados ---
  type TipoLaudo = 'entrada' | 'saida'
  interface FormLaudo {
    numero: string; data_vistoria: string; data_assinatura: string; status: string
    prazo_contestacao: string; contestacao_recebida_em: string; contestacao_status: string
    itens_contestados: string; observacao: string; anexo_id: string
  }
  const LAUDO_VAZIO: FormLaudo = {
    numero: '', data_vistoria: '', data_assinatura: '', status: 'pendente',
    prazo_contestacao: '', contestacao_recebida_em: '', contestacao_status: 'nao_recebida',
    itens_contestados: '', observacao: '', anexo_id: '',
  }
  const [formLaudos, setFormLaudos] = useState<Record<string, FormLaudo>>({})
  const [arquivoLaudo, setArquivoLaudo] = useState<Record<string, File | null>>({})
  const [salvandoLaudo, setSalvandoLaudo] = useState('')

  function chaveLaudo(contratoId: number, tipo: TipoLaudo) { return `${contratoId}-${tipo}` }
  function laudoDoContrato(contratoId: number, tipo: TipoLaudo): Row | undefined {
    return laudos.find((l) => Number(l.contrato_id) === contratoId && String(l.tipo) === tipo)
  }
  function formDoLaudo(contratoId: number, tipo: TipoLaudo): FormLaudo {
    const chave = chaveLaudo(contratoId, tipo)
    if (formLaudos[chave]) return formLaudos[chave]
    const l = laudoDoContrato(contratoId, tipo)
    if (!l) return LAUDO_VAZIO
    const data = (v: unknown) => (v ? String(v).slice(0, 10) : '')
    return {
      numero: String(l.numero ?? ''), data_vistoria: data(l.data_vistoria),
      data_assinatura: data(l.data_assinatura), status: String(l.status ?? 'pendente'),
      prazo_contestacao: data(l.prazo_contestacao),
      contestacao_recebida_em: data(l.contestacao_recebida_em),
      contestacao_status: String(l.contestacao_status ?? 'nao_recebida'),
      itens_contestados: String(l.itens_contestados ?? ''),
      observacao: String(l.observacao ?? ''),
      anexo_id: l.anexo_id ? String(l.anexo_id) : '',
    }
  }
  function mudarFormLaudo(contratoId: number, tipo: TipoLaudo, campo: keyof FormLaudo, valor: string) {
    const chave = chaveLaudo(contratoId, tipo)
    setFormLaudos((atual) => ({ ...atual, [chave]: { ...formDoLaudo(contratoId, tipo), [campo]: valor } }))
  }

  async function salvarLaudo(contrato: Row, tipo: TipoLaudo) {
    limparMensagens()
    const contratoId = Number(contrato.id)
    const chave = chaveLaudo(contratoId, tipo)
    const form = formDoLaudo(contratoId, tipo)
    setSalvandoLaudo(chave)
    try {
      let anexoId: number | null = form.anexo_id ? Number(form.anexo_id) : null
      const arquivo = arquivoLaudo[chave]
      if (arquivo) {
        const anexo = await enviarAnexo({
          arquivo,
          tipo: tipo === 'entrada' ? 'laudo_entrada' : 'laudo_saida',
          inquilino_nome: String(contrato.inquilino_nome ?? 'Sem inquilina'),
          contrato_id: contratoId,
        })
        anexoId = anexo.id
        await registrarAuditoria('criar', 'anexos_contrato', anexo.id,
          `${anexo.nome_arquivo} — ${tipo === 'entrada' ? 'Laudo de entrada' : 'Laudo de saída'}`)
      }
      const payload = {
        contrato_id: contratoId,
        imovel_id: contrato.imovel_id ? Number(contrato.imovel_id) : null,
        tipo,
        numero: form.numero.trim() || null,
        data_vistoria: form.data_vistoria || null,
        data_assinatura: form.data_assinatura || null,
        status: form.status,
        prazo_contestacao: tipo === 'entrada' ? (form.prazo_contestacao || null) : null,
        contestacao_recebida_em: tipo === 'entrada' ? (form.contestacao_recebida_em || null) : null,
        contestacao_status: tipo === 'entrada' ? form.contestacao_status : 'nao_recebida',
        itens_contestados: tipo === 'entrada' ? (form.itens_contestados.trim() || null) : null,
        observacao: form.observacao.trim() || null,
        anexo_id: anexoId,
        updated_at: new Date().toISOString(),
      }
      const { data: salvo, error } = await supabase
        .from('laudos_vistoria')
        .upsert(payload, { onConflict: 'contrato_id,tipo' })
        .select('id').single()
      if (error) {
        return setErro(/laudos_vistoria|does not exist|schema cache/i.test(error.message)
          ? 'A tabela de laudos ainda não existe — rode a migration 0015 no Supabase (SQL Editor).'
          : erroAmigavel(error, 'Não consegui salvar o laudo.'))
      }
      await registrarAuditoria('salvar', 'laudos_vistoria', (salvo as { id?: number } | null)?.id,
        `Laudo de ${tipo} — ${String(contrato.inquilino_nome)} — ${form.status}`)
      setArquivoLaudo((atual) => ({ ...atual, [chave]: null }))
      setFormLaudos((atual) => { const copia = { ...atual }; delete copia[chave]; return copia })
      setMsg(`Laudo de ${tipo} salvo. Nada foi enviado para a inquilina.`)
      carregar()
      carregarAnexos()
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    } finally {
      setSalvandoLaudo('')
    }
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
    if (!await confirmarAcao('Revogar este convite? Ele não poderá mais ser usado.')) return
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
    if (!await confirmarAcao(`Enviar e-mail de redefinição de senha para ${email}? A pessoa cria a senha nova pelo link do e-mail.`)) return
    limparMensagens()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/login` })
    if (error) return setErro(erroAmigavel(error, 'Não consegui enviar o e-mail. O envio pode ter batido no limite — tente de novo em alguns minutos.'))
    await registrarAuditoria('redefinir_senha', 'profiles', undefined, email)
    setMsg(`E-mail de redefinição enviado para ${email}. Peça para a pessoa olhar a caixa de entrada e o spam.`)
  }
  async function alternarAtivoAcesso(a: Row) {
    if (String(a.id) === perfil.id) return setErro('Você não pode desativar o próprio acesso.')
    const vaiDesativar = Boolean(a.ativo)
    if (!await confirmarAcao(vaiDesativar ? `Desativar o acesso de ${String(a.nome)}? A pessoa não entra mais até reativar.` : `Reativar o acesso de ${String(a.nome)}?`)) return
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
  const [anexoArquivos, setAnexoArquivos] = useState<File[]>([])
  const [loteAnexosIds, setLoteAnexosIds] = useState<number[]>([])
  const [lendoPdf, setLendoPdf] = useState(false)
  const [revisao, setRevisao] = useState<DadosMesclados | null>(null)
  type OrigemRevisao = { nome: string; arquivo: File | null; anexo: AnexoContrato | null; tipoDetectado?: string }
  const [revisaoOrigem, setRevisaoOrigem] = useState<OrigemRevisao | null>(null)
  const [revisaoOrigens, setRevisaoOrigens] = useState<OrigemRevisao[]>([])
  const [loteChavesEntregues, setLoteChavesEntregues] = useState(false)
  const [loteIptuMeses, setLoteIptuMeses] = useState('2,3,4,5,6,7,8,9,10,11')
  const [loteCondominioDia, setLoteCondominioDia] = useState(10)
  const [loteProprietarios, setLoteProprietarios] = useState('')
  const [loteEmailInquilina, setLoteEmailInquilina] = useState('')
  const [loteContatoInquilina, setLoteContatoInquilina] = useState('')
  const [loteObservacao, setLoteObservacao] = useState('')
  const [buscaCliente, setBuscaCliente] = useState('')
  const [historicoImovelId, setHistoricoImovelId] = useState<number | null>(null)
  const [historicoForm, setHistoricoForm] = useState({ id: 0, imovel_id: 0, contrato_id: 0, data_evento: hojeISO(), titulo: '', detalhe: '' })

  async function carregarAnexos() {
    try {
      setAnexos(await listarAnexos())
      setAnexosProntos(true)
    } catch {
      setAnexos([])
      setAnexosProntos(false) // tabela ainda não existe (rode a migration 0005)
    }
  }

  /** Lê um ou vários PDFs no navegador e mescla a revisão. Nada é salvo. */
  async function lerPdfs(itens: { arquivo: File; nome: string; anexo: AnexoContrato | null }[]) {
    limparMensagens()
    if (!itens.length) return setErro('Escolha pelo menos um PDF ou marque um anexo já guardado.')
    setLendoPdf(true)
    try {
      const leituras = []
      const origens: OrigemRevisao[] = []
      for (const item of itens) {
        const { texto, paginas } = await extrairTextoPdf(item.arquivo)
        if (texto.trim().length < 50) {
          setErro(`Não consegui ler o texto de ${item.nome}. Pode ser PDF escaneado (foto). Nada foi salvo.`)
          return
        }
        const leitura = interpretarTexto(texto, paginas)
        leituras.push(leitura)
        origens.push({ nome: item.nome, arquivo: item.arquivo, anexo: item.anexo, tipoDetectado: leitura.tipo })
      }
      const dados = mesclarLeituras(leituras)
      setRevisao(dados)
      setRevisaoOrigens(origens)
      setRevisaoOrigem(origens[0] ?? null)
      setLoteProprietarios(dados.contrato.locador_nome.valor ?? '')
      if (!anexoInquilino.trim() && dados.contrato.inquilino_nome.valor) {
        setAnexoInquilino(dados.contrato.inquilino_nome.valor)
      }
      setMsg(`${origens.length} documento(s) lido(s): ${leituras.map((l) => rotuloTipoDocumento(l.tipo)).join(', ')}. Confira a revisão e os ajustes — nada foi salvo ainda.`)
    } catch {
      setErro('Não consegui ler um dos PDFs. Confira os arquivos e tente de novo. Nada foi salvo.')
    } finally {
      setLendoPdf(false)
    }
  }

  async function lerPdf(arquivo: File, nome: string, anexo: AnexoContrato | null) {
    await lerPdfs([{ arquivo, nome, anexo }])
  }

  async function enviarELerAnexo(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    const arquivos = anexoArquivos.length ? anexoArquivos : anexoArquivo ? [anexoArquivo] : []
    const invalidos = arquivos.filter((a) => !a.name.toLowerCase().endsWith('.pdf') && a.type !== 'application/pdf')
    if (invalidos.length) return setErro(`Estes arquivos não são PDF: ${invalidos.map((a) => a.name).join(', ')}`)
    const itens: { arquivo: File; nome: string; anexo: AnexoContrato | null }[] =
      arquivos.map((arquivo) => ({ arquivo, nome: arquivo.name, anexo: null }))
    for (const id of loteAnexosIds) {
      const anexo = anexos.find((a) => a.id === id)
      if (!anexo) continue
      const blob = await baixarAnexo(anexo)
      itens.push({
        arquivo: new File([blob], anexo.nome_arquivo, { type: 'application/pdf' }),
        nome: anexo.nome_arquivo,
        anexo,
      })
    }
    await lerPdfs(itens)
  }

  async function lerAnexoSalvo(anexo: AnexoContrato) {
    limparMensagens()
    try {
      const blob = await baixarAnexo(anexo)
      await lerPdf(new File([blob], anexo.nome_arquivo, { type: 'application/pdf' }), anexo.nome_arquivo, anexo)
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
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

  /** Guarda todos os anexos da revisão e, se pedido, aplica aos formulários. */
  async function salvarAnexoRevisao(aplicar: boolean) {
    if (!revisao || !revisaoOrigens.length) return
    limparMensagens()
    try {
      for (const origem of revisaoOrigens) {
        if (origem.anexo) continue
        if (!origem.arquivo) return setErro(`O arquivo ${origem.nome} não está mais disponível. Escolha os PDFs de novo.`)
        const tipoFinal: TipoAnexo =
          origem.tipoDetectado === 'locacao' || origem.tipoDetectado === 'administracao' || origem.tipoDetectado === 'intermediacao' || origem.tipoDetectado === 'termo'
            ? origem.tipoDetectado
            : anexoTipo
        const anexo = await enviarAnexo({
          arquivo: origem.arquivo,
          tipo: tipoFinal,
          inquilino_nome: anexoInquilino.trim() || revisao.contrato.inquilino_nome.valor || 'Sem inquilina',
          contrato_id: anexoContratoId ? Number(anexoContratoId) : null,
        })
        await registrarAuditoria('criar', 'anexos_contrato', anexo.id, `${anexo.nome_arquivo} — ${ROTULO_TIPO_ANEXO[anexo.tipo_documento]}`)
      }
      if (aplicar) {
        const existente = aplicarRevisao(revisao)
        setMsg(existente
          ? `Anexos guardados. Imóvel já cadastrado ("${String(existente.titulo)}") — não foi duplicado; confira o contrato na aba Contratos.`
          : 'Anexos guardados e dados aplicados aos formulários. Confira antes de salvar.')
      } else {
        setMsg('Anexos guardados na pasta da inquilina.')
      }
      setRevisao(null); setRevisaoOrigem(null); setRevisaoOrigens([])
      setAnexoArquivo(null); setAnexoArquivos([]); setLoteAnexosIds([])
      carregarAnexos()
    } catch (err) {
      setErro(erroAnexoAmigavel(err))
    }
  }

  /** Cadastro em lote: um imóvel, locação + administração + intermediação
   *  quando presentes, termo/outro como anexo, tudo vinculado. Reutiliza
   *  imóvel e contratos já existentes no mesmo período. Lembretes nascem
   *  desligados e nenhum convite, cobrança ou notificação é enviado. */
  async function cadastrarAutomaticamente() {
    if (!revisao || !revisaoOrigens.length) return
    const tipos = [...new Set(revisao.leituras.map((l) => l.tipo))]
      .filter((t): t is TipoContrato => t === 'locacao' || t === 'administracao' || t === 'intermediacao')
    if (!tipos.length) {
      return setErro('Nenhum contrato foi detectado nos documentos. Use "Salvar só os anexos" ou aplique aos formulários.')
    }
    limparMensagens()
    const im = revisao.imovel
    const ct = revisao.contrato
    const faltando: string[] = []
    if (!ct.inquilino_nome.valor) faltando.push('nome da inquilina')
    if (!(loteProprietarios.trim() || ct.locador_nome.valor)) faltando.push('nome do(s) proprietário(s)')
    if (!ct.inicio.valor || !ct.fim.valor) faltando.push('início e fim do contrato')
    if (!(ct.aluguel.valor && ct.aluguel.valor > 0)) faltando.push('valor do aluguel')
    if (faltando.length) {
      return setErro(`Falta(m): ${faltando.join(', ')}. Complete nos ajustes/formulários. Nada foi salvo.`)
    }
    try {
      const existente = encontrarImovelExistente(im)
      let imovelId: number
      let reutilizou = false
      const calendario = {
        condominio_dia_vencimento: Math.min(28, Math.max(1, loteCondominioDia || 10)),
        iptu_meses: mesesIptu(loteIptuMeses),
        iptu_parcela_a_confirmar: false,
      }
      if (existente) {
        imovelId = Number(existente.id)
        reutilizou = true
        const { error } = await supabase.from('imoveis').update({
          ...calendario,
          ...(loteChavesEntregues && tipos.includes('locacao') ? { status: 'alugado' } : {}),
        }).eq('id', imovelId)
        if (error && !/condominio_dia_vencimento|iptu_meses|schema cache/i.test(error.message)) throw error
      } else {
        if (!im.titulo.valor || !im.endereco.valor) {
          return setErro('Falta o título ou o endereço do imóvel. Aplique aos formulários e complete. Nada foi salvo.')
        }
        const tiposImovelValidos = ['apartamento', 'kitnet', 'casa', 'sobrado', 'cobertura', 'comercial', 'galpao', 'terreno']
        const payloadImovel: Record<string, unknown> = {
          titulo: im.titulo.valor,
          tipo: tiposImovelValidos.includes(String(im.tipo.valor ?? '')) ? String(im.tipo.valor) : 'apartamento',
          endereco: im.endereco.valor,
          bairro: im.bairro.valor || null,
          cidade: im.cidade.valor || 'Jundiaí',
          proprietario_nome: loteProprietarios.trim() || im.proprietario_nome.valor || ct.locador_nome.valor,
          aluguel: im.aluguel.valor ?? ct.aluguel.valor ?? 0,
          condominio: im.condominio.valor ?? 0,
          iptu_mensal: im.iptu_mensal.valor ?? 0,
          ...calendario,
          area_privativa: im.area_privativa.valor && im.area_privativa.valor > 0 ? im.area_privativa.valor : null,
          vagas_garagem: im.vagas_garagem.valor ?? 0,
          quartos: null,
          matricula: im.matricula.valor || null,
          observacao: `Cadastro em lote em ${hojeISO()} — confira os dados. ${loteObservacao.trim()}`.trim(),
          status: loteChavesEntregues && tipos.includes('locacao') ? 'alugado' : 'vago',
        }
        let { data: imovelCriado, error: erroImovel } = await supabase
          .from('imoveis').insert(payloadImovel).select('id').single()
        if (erroImovel && /condominio_dia_vencimento|iptu_meses|schema cache/i.test(erroImovel.message)) {
          const { condominio_dia_vencimento: _dia, iptu_meses: _meses, ...semCalendario } = payloadImovel
          ;({ data: imovelCriado, error: erroImovel } = await supabase
            .from('imoveis').insert(semCalendario).select('id').single())
        }
        if (erroImovel || !imovelCriado) return setErro(erroAmigavel(erroImovel, 'Não consegui criar o imóvel.'))
        imovelId = Number((imovelCriado as { id?: number }).id)
      }

      const contratosBase: Row[] = [...contratos]
      const idsPorTipo = new Map<TipoContrato, number>()
      const criados: string[] = []
      const reutilizados: string[] = []
      for (const tipo of tipos) {
        const jaExiste = contratosBase.find((c) => Number(c.imovel_id) === imovelId
          && tipoContrato(c) === tipo
          && ['ativo', 'aguardando_chaves'].includes(String(c.status))
          && String(ct.inicio.valor) <= String(c.fim)
          && String(ct.fim.valor) >= String(c.inicio))
        if (jaExiste) {
          idsPorTipo.set(tipo, Number(jaExiste.id))
          reutilizados.push(rotuloTipoContrato(tipo))
          continue
        }
        const novo: NovoContrato = {
          ...CONTRATO_VAZIO,
          imovel_id: String(imovelId),
          tipo,
          ativo: loteChavesEntregues,
          inquilino_nome: ct.inquilino_nome.valor ?? '',
          inquilino_email: loteEmailInquilina.trim(),
          inquilino_contato: loteContatoInquilina.trim(),
          locador_nome: loteProprietarios.trim() || ct.locador_nome.valor || '',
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
          observacao: [
            `Cadastro em lote em ${hojeISO()} — confira os dados.`,
            'Lucas não recebe, custodia nem repassa aluguel, encargos ou caução; pagamento direto ao proprietário.',
            loteObservacao.trim(),
          ].filter(Boolean).join(' '),
        }
        const resultado = await inserirContrato(novo, contratosBase)
        if (typeof resultado === 'string') {
          return setErro(`${resultado} Imóvel ${reutilizou ? 'reutilizado' : 'criado'}; contratos já criados neste lote: ${criados.join(', ') || 'nenhum'}. Confira em Contratos antes de tentar de novo.`)
        }
        idsPorTipo.set(tipo, resultado.id)
        criados.push(rotuloTipoContrato(tipo))
        contratosBase.push({
          id: resultado.id, imovel_id: imovelId, tipo, status: loteChavesEntregues ? 'ativo' : 'aguardando_chaves',
          inicio: novo.inicio, fim: novo.fim, inquilino_nome: novo.inquilino_nome,
        })
        await registrarAuditoria('criar', 'contratos', resultado.id,
          `Lote — ${rotuloTipoContrato(tipo)} — ${novo.inquilino_nome} — lembretes desligados`)
      }

      const contratoPadrao = idsPorTipo.get('locacao') ?? [...idsPorTipo.values()][0]
      for (const origem of revisaoOrigens) {
        const tipoOrigem = origem.tipoDetectado
        const contratoId = tipoOrigem === 'locacao' || tipoOrigem === 'administracao' || tipoOrigem === 'intermediacao'
          ? idsPorTipo.get(tipoOrigem) ?? contratoPadrao
          : contratoPadrao
        if (origem.anexo) {
          if (origem.anexo.contrato_id !== contratoId) await vincularAnexoContrato(origem.anexo.id, contratoId)
        } else if (origem.arquivo) {
          const tipoFinal: TipoAnexo =
            tipoOrigem === 'locacao' || tipoOrigem === 'administracao' || tipoOrigem === 'intermediacao' || tipoOrigem === 'termo'
              ? tipoOrigem
              : anexoTipo
          const anexo = await enviarAnexo({
            arquivo: origem.arquivo,
            tipo: tipoFinal,
            inquilino_nome: anexoInquilino.trim() || ct.inquilino_nome.valor || 'Sem inquilina',
            contrato_id: contratoId,
          })
          await registrarAuditoria('criar', 'anexos_contrato', anexo.id, `${anexo.nome_arquivo} — ${ROTULO_TIPO_ANEXO[anexo.tipo_documento]}`)
        }
      }

      setRevisao(null); setRevisaoOrigem(null); setRevisaoOrigens([])
      setAnexoArquivo(null); setAnexoArquivos([]); setLoteAnexosIds([])
      setMsg(`Negócio cadastrado em lote: imóvel ${reutilizou ? 'reutilizado sem duplicar' : 'criado'}; contratos criados: ${criados.join(', ') || 'nenhum'}${reutilizados.length ? `; reutilizados: ${reutilizados.join(', ')}` : ''}; anexos vinculados. Lembretes desligados — nenhum convite, cobrança ou notificação foi enviado.`)
      setAba('Clientes')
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
    if (!await confirmarAcao(`Excluir o anexo ${anexo.nome_arquivo}? O arquivo sai do armazenamento.`)) return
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

  // --- Pasta completa do imóvel: visualizar/editar/subir documento ---
  const [docForm, setDocForm] = useState({ titulo: '', tipo: 'outro' as TipoAnexo, contrato_id: '', observacao: '' })
  const [docArquivo, setDocArquivo] = useState<File | null>(null)
  const [docEditando, setDocEditando] = useState<AnexoContrato | null>(null)
  const [docSalvando, setDocSalvando] = useState(false)

  async function visualizarAnexoClick(anexo: AnexoContrato) {
    const janela = window.open('', '_blank')
    limparMensagens()
    try {
      const url = await urlVisualizarAnexo(anexo)
      if (janela) janela.location.href = url
      else window.open(url, '_blank')
    } catch (err) {
      janela?.close()
      setErro(erroAnexoAmigavel(err))
    }
  }

  async function salvarDocumentoPasta(e: React.FormEvent) {
    e.preventDefault()
    limparMensagens()
    const contrato = contratos.find((c) => String(c.id) === docForm.contrato_id)
    const inquilino = contrato ? String(contrato.inquilino_nome) : anexoInquilino.trim()
    if (!docEditando && !docArquivo) return setErro('Escolha o arquivo do documento (PDF, JPG ou PNG).')
    if (!inquilino) return setErro('Vincule a um contrato ou informe a inquilina da pasta.')
    setDocSalvando(true)
    try {
      if (docEditando) {
        await atualizarAnexo(docEditando.id, {
          titulo: docForm.titulo.trim() || null,
          tipo_documento: docForm.tipo,
          observacao: docForm.observacao.trim() || null,
          contrato_id: docForm.contrato_id ? Number(docForm.contrato_id) : null,
        })
        await registrarAuditoria('editar', 'anexos_contrato', docEditando.id, docForm.titulo || docEditando.nome_arquivo)
        setMsg('Documento atualizado na pasta.')
      } else if (docArquivo) {
        const anexo = await enviarAnexo({
          arquivo: docArquivo, tipo: docForm.tipo, inquilino_nome: inquilino,
          contrato_id: docForm.contrato_id ? Number(docForm.contrato_id) : null,
          titulo: docForm.titulo, observacao: docForm.observacao,
        })
        await registrarAuditoria('criar', 'anexos_contrato', anexo.id, `${anexo.titulo || anexo.nome_arquivo} — ${ROTULO_TIPO_ANEXO[anexo.tipo_documento]}`)
        setMsg('Documento guardado na pasta completa do imóvel. Nada foi enviado a ninguém.')
      }
      setDocForm({ titulo: '', tipo: 'outro', contrato_id: '', observacao: '' })
      setDocArquivo(null); setDocEditando(null)
      carregarAnexos()
    } catch (err) { setErro(erroAnexoAmigavel(err)) } finally { setDocSalvando(false) }
  }

  function editarDocumentoPasta(a: AnexoContrato) {
    setDocEditando(a)
    setDocForm({ titulo: a.titulo ?? '', tipo: a.tipo_documento, contrato_id: a.contrato_id ? String(a.contrato_id) : '', observacao: a.observacao ?? '' })
    setDocArquivo(null)
    irParaFormulario('form-pasta-documento')
  }

  // --- Pré-visualização do Portal (ver como a inquilina vê) ---
  const [previewContrato, setPreviewContrato] = useState<Row | null>(null)
  const [previewDados, setPreviewDados] = useState<DadosPortal | null>(null)
  const [previewCarregando, setPreviewCarregando] = useState(false)
  const [previewQr, setPreviewQr] = useState<Record<number, string>>({})
  const previewRef = useRef<HTMLDivElement | null>(null)
  // A prévia abre abaixo da tabela: no celular ela ficava fora da tela e
  // parecia que o botão "Ver como inquilina" não tinha feito nada.
  useEffect(() => {
    if (previewContrato) { previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); previewRef.current?.focus({ preventScroll: true }) }
  }, [previewContrato])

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
  const previewLocadorRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (previewLocadorContrato) { previewLocadorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); previewLocadorRef.current?.focus({ preventScroll: true }) }
  }, [previewLocadorContrato])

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
    if (!await confirmarAcao('Restaurar substitui todos os dados atuais. Confirmar?')) return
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
  const taxaMensalPrevista = contratosLocacaoAtivos.reduce((s, c) => s + Number(c.aluguel ?? 0) * Number(c.taxa_admin_pct ?? 10) / 100, 0)
  const contratosIntermediacao = contratosAtivos.filter((c) => String(c.tipo) === 'intermediacao')
  const parseReaisObs = (texto: string, regex: RegExp) => { const m = texto.match(regex); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : 0 }
  // Intermediação sempre pelo valor total do contrato: a divisão entre
  // corretores é negociação pessoal e não vira regra do sistema.
  const previsoesIntermediacao = contratosIntermediacao.map((c) => {
    const obs = String(c.observacao ?? '')
    const total = parseReaisObs(obs, /Valor único de R\$\s*([\d.,]+)/i) || Number(c.aluguel ?? 0)
    const vistoria = parseReaisObs(obs, /\+ R\$\s*([\d.,]+) de vistoria/i)
    const locacao = contratosLocacaoAtivos.find((l) => Number(l.imovel_id) === Number(c.imovel_id))
    const aluguel = Number(locacao?.aluguel ?? c.aluguel ?? 0)
    const administracaoMensal = aluguel * Number(locacao?.taxa_admin_pct ?? 10) / 100
    return { contrato: c, total, vistoria, aluguel, administracaoMensal, unicoTotal: total + vistoria, fonte: obs }
  })
  const intermediacaoTotal = previsoesIntermediacao.reduce((s, x) => s + x.total, 0)
  const vistoriaTotal = previsoesIntermediacao.reduce((s, x) => s + x.vistoria, 0)
  // Clientes é uma visão derivada: nenhuma tabela nova, nenhuma duplicação.
  // Agrupa por inquilina e proprietário a partir de contratos, imóveis,
  // anexos, apólices, cobranças e chamados já carregados.
  const clientes = (() => {
    const mapa = new Map<string, {
      chave: string; nome: string; papeis: Set<string>; contratos: Row[]; imoveis: Row[]
      anexos: AnexoContrato[]; seguros: Row[]; cobrancas: Row[]; chamados: Row[]; laudos: Row[]; contas: Row[]; documentos: Row[]; historico: Row[]; caucao: Row[]
      email: string; contato: string
    }>()
    const obter = (nomeBruto: unknown, papel: string) => {
      const nome = String(nomeBruto ?? '').trim()
      if (!nome) return null
      const chave = nome.toLocaleLowerCase('pt-BR')
      if (!mapa.has(chave)) {
        mapa.set(chave, {
          chave, nome, papeis: new Set(), contratos: [], imoveis: [], anexos: [],
          seguros: [], cobrancas: [], chamados: [], laudos: [], contas: [], documentos: [], historico: [], caucao: [], email: '', contato: '',
        })
      }
      const cliente = mapa.get(chave)!
      cliente.papeis.add(papel)
      return cliente
    }
    for (const c of contratos) {
      const inquilina = obter(c.inquilino_nome, 'Inquilina')
      const proprietario = obter(c.locador_nome, 'Proprietário')
      const imovelContrato = imoveis.find((i) => Number(i.id) === Number(c.imovel_id))
      for (const cliente of [inquilina, proprietario]) {
        if (!cliente) continue
        if (!cliente.contratos.some((x) => Number(x.id) === Number(c.id))) cliente.contratos.push(c)
        if (imovelContrato && !cliente.imoveis.some((x) => Number(x.id) === Number(imovelContrato.id))) {
          cliente.imoveis.push(imovelContrato)
        }
        cliente.cobrancas.push(...cobrancas.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.cobrancas.some((y) => Number(y.id) === Number(x.id))))
        cliente.chamados.push(...chamados.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.chamados.some((y) => Number(y.id) === Number(x.id))))
        cliente.anexos.push(...anexos.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.anexos.some((y) => y.id === x.id)))
        cliente.seguros.push(...seguros.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.seguros.some((y) => y.id === x.id)))
        cliente.laudos.push(...laudos.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.laudos.some((y) => y.id === x.id)))
        cliente.contas.push(...consumo.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.contas.some((y) => y.id === x.id)))
        cliente.documentos.push(...documentosFinanceiros.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.documentos.some((y) => y.id === x.id)))
        cliente.historico.push(...auditoria.filter((x) => Number(x.imovel_id) === Number(c.imovel_id)
          && !cliente.historico.some((y) => y.id === x.id)))
        cliente.caucao.push(...caucaoParcelas.filter((x) => Number(x.contrato_id) === Number(c.id)
          && !cliente.caucao.some((y) => y.id === x.id)))
      }
      if (inquilina) {
        inquilina.email ||= String(c.inquilino_email ?? '')
        inquilina.contato ||= String(c.inquilino_contato ?? '')
      }
    }
    for (const i of imoveis) {
      const proprietario = obter(i.proprietario_nome, 'Proprietário')
      if (proprietario && !proprietario.imoveis.some((x) => Number(x.id) === Number(i.id))) {
        proprietario.imoveis.push(i)
      }
    }
    for (const a of anexos) {
      const inquilina = obter(a.inquilino_nome, 'Inquilina')
      if (inquilina && !inquilina.anexos.some((x) => x.id === a.id)) inquilina.anexos.push(a)
    }
    for (const seguro of seguros) {
      const segurada = obter(String(seguro.observacao ?? '').match(/Segurada:\s*([^.;]+)/)?.[1], 'Segurada')
      if (segurada && !segurada.seguros.some((x) => x.id === seguro.id)) segurada.seguros.push(seguro)
    }
    return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  })()
  const clientesFiltrados = clientes.filter((c) => {
    const termo = buscaCliente.trim().toLocaleLowerCase('pt-BR')
    if (!termo) return true
    return [c.nome, c.email, c.contato, ...c.papeis,
      ...c.imoveis.map((i) => `${String(i.titulo)} ${String(i.endereco)}`),
    ].join(' ').toLocaleLowerCase('pt-BR').includes(termo)
  })
  const clienteDetalhe = clientes.find((c) => c.chave === clienteSelecionado) ?? null
  const chamadosAbertos = chamados.filter(chamadoAberto)
  const chamadosConcluidos = chamados.filter(chamadoConcluido)
  const segurosNaoPagos = seguros.filter((seguro) => estadoPagamentoSeguro(seguro).status === 'nao_pago')
  async function visualizarSeguroAdmin(seguro: Row) {
    limparMensagens()
    const janela = window.open('', '_blank')
    try {
      const url = await urlVisualizarApolice(seguro as unknown as Seguro)
      if (janela) janela.location.href = url
      else window.location.href = url
    } catch (err) {
      janela?.close()
      setErro(err instanceof Error ? err.message : 'Não consegui abrir a apólice.')
    }
  }
  async function baixarSeguroAdmin(seguro: Row) {
    limparMensagens()
    try {
      const blob = await baixarApolice(seguro as unknown as Seguro)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = String(seguro.nome_arquivo ?? 'apolice.pdf')
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não consegui baixar a apólice.')
    }
  }
  function resumoSeguro(seguro: Row): string {
    const pagamento = estadoPagamentoSeguro(seguro)
    return `${String(seguro.seguradora ?? '')} — apólice ${String(seguro.numero_apolice ?? '')}${pagamento.segurada ? ` • segurada(o): ${pagamento.segurada}` : ''} • ${pagamento.rotulo}: ${formatarReais(Number(seguro.premio ?? 0))}${pagamento.vencimento ? `, venc. ${formatarData(pagamento.vencimento)}` : ''} • vigência até ${formatarData(seguro.fim_vigencia)} • ${seguro.arquivo ? 'PDF anexo' : 'PDF ainda não anexado'}`
  }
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
  const agendaAtrasadasSemChamados = eventosAgendaPendentes.filter((e) => e.data < hoje && e.categoria !== 'chamado').length
  // Contador nas abas (só aparece quando há algo pendente).
  const contagemAbas: Record<string, number> = {
    Agenda: agendaAtrasadasSemChamados,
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
  const imoveisAlugados = imoveis.filter((i) => i.status === 'alugado').length
  const ocupacaoCarteira = imoveis.length ? Math.round((imoveisAlugados / imoveis.length) * 100) : 0
  const proximosEventos = (() => {
    const vistos = new Set<string>()
    return eventosAgendaPendentes.filter((e) => {
      if (e.data < hoje) return false
      if (e.categoria !== 'chamado') return true
      const chave = `${e.data}:${e.detalhes.match(/Com: ([^•]+)/)?.[1]?.trim() ?? e.titulo}`
      if (vistos.has(chave)) return false
      vistos.add(chave)
      return true
    }).slice(0, 5)
  })()
  const atividadesRecentes = auditoria.slice(0, 5)
  const amanha = somarDias(hoje, 1)
  const saudacaoDia = horaAtual < 12 ? 'Bom dia' : horaAtual < 18 ? 'Boa tarde' : 'Boa noite'
  const compromissosAmanha = eventosAgendaPendentes.filter((e) => e.data === amanha)
  type PendenciaDashboard = {
    id: string; data: string; titulo: string; subtitulo: string; detalhe: string
    prioridade: 'baixa' | 'media' | 'alta' | 'urgente'; aba: Aba; rotulo: string; grupo: 'manutencao' | 'registro'
  }
  const limitePendencias = somarDias(hoje, 30)
  const pendenciasBase: PendenciaDashboard[] = [
    ...eventosAgendaPendentes
      .filter((e) => e.data <= limitePendencias && e.categoria !== 'chamado' && !(e.categoria === 'laudo' && laudos.length > 0))
      .map((e) => ({
        id: `agenda:${e.id}`, data: e.data, titulo: e.titulo,
        subtitulo: [e.imovelTitulo, e.inquilinoNome].filter(Boolean).join(' • '),
        detalhe: [e.detalhes, ...(e.passos ?? [])].filter(Boolean).join('\n'),
        prioridade: e.prioridade, aba: (e.aba && (ABAS as readonly string[]).includes(e.aba) ? e.aba : 'Agenda') as Aba,
        rotulo: e.categoria === 'seguro' ? 'Seguro' : e.categoria === 'cobranca' ? 'Cobrança' : 'Registro', grupo: 'registro' as const,
      })),
    ...documentosFinanceiros
      .filter((d) => {
        if (String(d.tipo ?? '') !== 'conta') return false
        const contrato = contratos.find((c) => Number(c.id) === Number(d.contrato_id))
        const inicioContrato = String(contrato?.inicio ?? '')
        const competencia = String(d.competencia ?? '')
        // Conta anterior ao contrato não é pendência da locação.
        // Ex.: condomínio competência nov/2026, vencido em 10/12, com
        // contrato começando em 12/12: fica só como documento histórico.
        if (inicioContrato && competencia && competencia < inicioContrato.slice(0, 7)) return false
        return String(d.vencimento ?? d.data ?? '') <= limitePendencias
          && !(seguros.length > 0 && /seguro|apólice|apolice/i.test(String(d.descricao ?? '')))
      })
      .map((d) => ({
        id: `documento:${String(d.id)}`, data: String(d.vencimento ?? d.data ?? hoje),
        titulo: String(d.descricao ?? 'Conta/documento').split(' — ')[0],
        subtitulo: `${formatarReais(Number(d.valor ?? 0))} • ${String(d.competencia ?? '')}`,
        detalhe: String(d.descricao ?? ''), prioridade: String(d.vencimento ?? d.data) < hoje ? 'alta' as const : 'media' as const,
        aba: 'Documentos & Relatórios' as Aba, rotulo: 'Registro', grupo: 'registro' as const,
      })),
    ...consumo
      .filter((c) => c.status === 'pendente')
      .map((c) => ({
        id: `consumo:${String(c.id)}`, data: String(c.vencimento ?? hoje),
        titulo: `Conta de ${ROTULO_TIPO_GERAL[String(c.tipo)] ?? String(c.tipo)} pendente`,
        subtitulo: `${String(c.concessionaria ?? '')} • ${formatarReais(Number(c.valor_total ?? 0))}`,
        detalhe: String(c.observacao ?? 'Conta de consumo aguardando conferência.'), prioridade: String(c.vencimento) < hoje ? 'alta' as const : 'media' as const,
        aba: 'Consumo' as Aba, rotulo: 'Registro', grupo: 'registro' as const,
      })),
    ...laudos
      .filter((l) => ['recebida', 'em_analise'].includes(String(l.contestacao_status)) || (l.prazo_contestacao && String(l.prazo_contestacao) >= hoje && String(l.prazo_contestacao) <= limitePendencias && !['encerrada', 'respondida'].includes(String(l.contestacao_status))))
      .map((l) => ({
        id: `laudo:${String(l.id)}`, data: String(l.prazo_contestacao ?? l.contestacao_recebida_em ?? hoje),
        titulo: `Laudo de ${String(l.tipo)} nº ${String(l.numero ?? '—')} ${String(l.status) === 'contestado' ? 'com apontamentos' : ''}`.trim(),
        subtitulo: `Apontamentos pós-entrega • prazo ${l.prazo_contestacao ? formatarData(l.prazo_contestacao) : '—'}`,
        detalhe: [String(l.itens_contestados ?? ''), String(l.observacao ?? '')].filter(Boolean).join('\n'),
        prioridade: 'alta' as const, aba: 'Laudos de vistoria' as Aba, rotulo: 'Registro', grupo: 'registro' as const,
      })),
  ]
  const preferenciasPorPendencia = new Map(preferenciasPendencias.map((x) => [String(x.chave), x]))
  const pesoPrioridade = { urgente: 0, alta: 1, media: 2, baixa: 3 }
  const pendenciasDashboard = pendenciasBase
    .filter((item) => !['resolvida', 'removida'].includes(String(preferenciasPorPendencia.get(item.id)?.status ?? '')))
    .map((item) => {
      const pref = preferenciasPorPendencia.get(item.id)
      const prioridade = pref && ['baixa', 'media', 'alta', 'urgente'].includes(String(pref.prioridade))
        ? String(pref.prioridade) as PendenciaDashboard['prioridade'] : item.prioridade
      return { ...item, prioridade, ordem: pref?.ordem == null ? null : Number(pref.ordem) }
    })
    .sort((a, b) =>
      (a.ordem == null ? 999999 : a.ordem) - (b.ordem == null ? 999999 : b.ordem)
      || pesoPrioridade[a.prioridade] - pesoPrioridade[b.prioridade]
      || a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo))
  const pendenciasUnicas = [...new Map(pendenciasDashboard.map((x) => [x.id, x])).values()]
  const pendenciasRegistro = pendenciasUnicas.filter((x) => x.grupo === 'registro')
  const pendenciasFiltradas = filtroPendencias === 'todas' ? pendenciasUnicas : pendenciasUnicas.filter((x) => x.grupo === filtroPendencias)
  const tituloCurtoPendencia = (titulo: string) => titulo.replace(/^[A-Z]{2,}\d*-\d{8}-\d+\s*[—-]\s*/, '')
  const rotuloStatusAcomp = rotuloStatusChamado
  // --- Dashboard escalável (10+ imóveis): resumo primeiro, detalhe por
  // grupo. Agrupa por imóvel e por responsável, prioriza atrasado e
  // urgente/alta, e cada grupo mostra poucos itens com "ver mais".
  const imovelDoChamado = (c: Row) => {
    const contrato = contratos.find((x) => Number(x.id) === Number(c.contrato_id))
    const imovel = imoveis.find((i) => Number(i.id) === Number(contrato?.imovel_id ?? c.imovel_id))
    return { id: imovel ? String(imovel.id) : 'sem-imovel', titulo: imovel ? String(imovel.titulo) : 'Sem imóvel vinculado' }
  }
  // Atrasado só é o chamado ainda na fila da administração (registrado)
  // com data vencida. Agendado/em andamento aguardando terceiro nunca
  // entra como atrasado nem como concluído.
  const chamadoAtrasado = (c: Row) => chamadoAtrasadoCanonico(c, hoje)
  const corDoChamado = (c: Row): 'manutencao' | 'aguardando' | 'atrasado' | 'concluido' => {
    const st = statusAcompanhamentoDe(c)
    if (['concluido', 'cancelado'].includes(st)) return 'concluido'
    if (chamadoAtrasado(c)) return 'atrasado'
    if (chamadoAguardandoTerceiro(c)) return 'aguardando'
    return 'manutencao'
  }
  const pesoUrgenciaChamado = (c: Row) => ({ urgente: 0, alta: 1, media: 2, baixa: 3 } as Record<string, number>)[String(c.prioridade ?? 'media')] ?? 2
  const ordenarChamadosDash = (lista: Row[]) => [...lista].sort((a, b) =>
    Number(chamadoAtrasado(b)) - Number(chamadoAtrasado(a))
    || pesoUrgenciaChamado(a) - pesoUrgenciaChamado(b)
    || String(a.data_proximo_passo ?? a.data_agendamento ?? '9999').localeCompare(String(b.data_proximo_passo ?? b.data_agendamento ?? '9999'))
    || Number(a.id) - Number(b.id))
  const chamadosBoardAbertos = ordenarChamadosDash(chamadosAbertos)
  const chamadosBoardConcluidos = ordenarChamadosDash(chamadosConcluidos)
  const chamadosAguardando = chamadosBoardAbertos.filter(chamadoAguardandoTerceiro)
  const chamadosAtrasados = chamadosBoardAbertos.filter(chamadoAtrasado)
  const imoveisComChamado = [...new Map(chamados.map((c) => { const i = imovelDoChamado(c); return [i.id, i] as const })).values()]
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'))
  const passaFiltroDash = (c: Row) => {
    if (filtroImovelDash !== 'todos' && imovelDoChamado(c).id !== filtroImovelDash) return false
    if (filtroCorDash !== 'todos' && corDoChamado(c) !== filtroCorDash) return false
    if (filtroUrgenciaDash === 'urgente_alta' && pesoUrgenciaChamado(c) > 1) return false
    if (filtroUrgenciaDash === 'media' && pesoUrgenciaChamado(c) !== 2) return false
    if (filtroUrgenciaDash === 'baixa' && pesoUrgenciaChamado(c) !== 3) return false
    return true
  }
  const abertosFiltradosDash = chamadosBoardAbertos.filter(passaFiltroDash)
  const concluidosFiltradosDash = chamadosBoardConcluidos.filter(passaFiltroDash)
  const agruparDash = (lista: Row[], chaveDe: (c: Row) => { id: string; titulo: string }) => {
    const mapa = new Map<string, { id: string; titulo: string; itens: Row[] }>()
    for (const c of lista) {
      const chave = chaveDe(c)
      if (!mapa.has(chave.id)) mapa.set(chave.id, { ...chave, itens: [] })
      mapa.get(chave.id)!.itens.push(c)
    }
    return [...mapa.values()].sort((a, b) =>
      b.itens.filter(chamadoAtrasado).length - a.itens.filter(chamadoAtrasado).length
      || b.itens.length - a.itens.length || a.titulo.localeCompare(b.titulo, 'pt-BR'))
  }
  const concluidosPorImovelDash = agruparDash(concluidosFiltradosDash, imovelDoChamado)
  const aguardandoPorDestino = agruparDash(abertosFiltradosDash, (c) => grupoResponsavelChamado(c))
    .sort((a, b) => (grupoResponsavelChamado(a.itens[0]).ordem - grupoResponsavelChamado(b.itens[0]).ordem))
  const gruposChamados = (() => {
    const mapa = new Map<string, { id: string; titulo: string; ordem: number; itens: Row[] }>()
    for (const c of chamados) {
      const grupo = grupoResponsavelChamado(c)
      if (!mapa.has(grupo.id)) mapa.set(grupo.id, { ...grupo, itens: [] })
      mapa.get(grupo.id)!.itens.push(c)
    }
    return [...mapa.values()]
      .map((grupo) => ({ ...grupo, itens: ordenarChamadosDash(grupo.itens) }))
      .sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, 'pt-BR'))
  })()
  const grupoDashAberto = (chave: string, itens: Row[]) => gruposDashAbertos[chave] ?? (chamados.length <= 12 || itens.some(chamadoAtrasado))
  const limiteGrupoDash = (chave: string) => limitesGrupoDash[chave] ?? 4
  async function salvarPreferenciasPendencias(itens: { chave: string; prioridade: string; ordem: number }[]) {
    setPreferenciasPendencias((atual) => {
      const mapa = new Map(atual.map((x) => [String(x.chave), x]))
      for (const item of itens) mapa.set(item.chave, { ...(mapa.get(item.chave) ?? {}), ...item })
      return [...mapa.values()]
    })
    if (!pendenciasProntas) { setMsg('Ordem/prioridade ajustada nesta tela. Rode a migration 0017 para persistir no banco.'); return }
    const { error } = await supabase.from('dashboard_pendencias').upsert(
      itens.map((item) => ({ ...item, updated_at: new Date().toISOString() })), { onConflict: 'chave' },
    )
    if (error) setErro('Não consegui salvar a ordem/prioridade das pendências. Rode a migration 0017 no Supabase.')
    else setMsg('Prioridades das pendências salvas.')
  }
  function moverPendencia(indice: number, direcao: -1 | 1) {
    const destino = indice + direcao
    if (destino < 0 || destino >= pendenciasDashboard.length) return
    const lista = [...pendenciasDashboard]
    const [item] = lista.splice(indice, 1)
    lista.splice(destino, 0, item)
    void salvarPreferenciasPendencias(lista.map((x, ordem) => ({ chave: x.id, prioridade: x.prioridade, ordem })))
  }
  function definirPrioridadePendencia(item: (typeof pendenciasDashboard)[number], prioridade: PendenciaDashboard['prioridade']) {
    void salvarPreferenciasPendencias([{ chave: item.id, prioridade, ordem: item.ordem ?? pendenciasDashboard.findIndex((x) => x.id === item.id) }])
  }
  async function resolverPendencia(item: (typeof pendenciasDashboard)[number], status: 'resolvida' | 'removida') {
    setPreferenciasPendencias((atual) => {
      const mapa = new Map(atual.map((x) => [String(x.chave), x]))
      mapa.set(item.id, { ...(mapa.get(item.id) ?? {}), chave: item.id, prioridade: item.prioridade, ordem: item.ordem ?? 0, status })
      return [...mapa.values()]
    })
    setPendenciaAberta('')
    const { error } = await supabase.from('dashboard_pendencias').upsert(
      [{ chave: item.id, prioridade: item.prioridade, ordem: item.ordem ?? 0, status, updated_at: new Date().toISOString() }],
      { onConflict: 'chave' },
    )
    if (error) setErro('A pendência saiu desta tela, mas não consegui gravar. Aplique a migration 0024 no Supabase.')
    else setMsg(status === 'resolvida' ? 'Pendência resolvida e removida da lista.' : 'Pendência removida da lista. O documento continua guardado.')
  }

  const historicoDoImovel = (imovelId: number) => auditoria
    .filter((x) => Number(x.imovel_id) === imovelId)
    .sort((a, b) => String(b.data_evento ?? b.created_at ?? '').localeCompare(String(a.data_evento ?? a.created_at ?? '')) || Number(b.id) - Number(a.id))
  function novoHistorico(imovel: Row) {
    const contrato = contratos.find((c) => Number(c.imovel_id) === Number(imovel.id) && ehLocacao(c))
    setHistoricoImovelId(Number(imovel.id))
    setHistoricoForm({ id: 0, imovel_id: Number(imovel.id), contrato_id: Number(contrato?.id ?? 0), data_evento: hojeISO(), titulo: '', detalhe: '' })
    irParaFormulario(`historico-imovel-${String(imovel.id)}`)
  }
  function editarHistorico(item: Row) {
    setHistoricoImovelId(Number(item.imovel_id))
    setHistoricoForm({
      id: Number(item.id), imovel_id: Number(item.imovel_id), contrato_id: Number(item.contrato_id ?? 0),
      data_evento: String(item.data_evento ?? String(item.created_at ?? hojeISO()).slice(0, 10)),
      titulo: String(item.titulo ?? item.acao ?? ''), detalhe: String(item.detalhe ?? ''),
    })
    irParaFormulario(`historico-imovel-${String(item.imovel_id)}`)
  }
  async function salvarHistorico(e: React.FormEvent) {
    e.preventDefault(); limparMensagens()
    if (!historicoForm.imovel_id || !historicoForm.titulo.trim() || !historicoForm.data_evento) { setErro('Informe imóvel, data e título do histórico.'); return }
    const { error } = await registrarHistoricoManual({
      id: historicoForm.id || undefined, imovelId: historicoForm.imovel_id,
      contratoId: historicoForm.contrato_id || undefined, dataEvento: historicoForm.data_evento,
      titulo: historicoForm.titulo, detalhe: historicoForm.detalhe,
    })
    if (error) { setErro(/imovel_id|data_evento|titulo/i.test(error.message) ? 'Aplique a migration 0016 no Supabase para ativar o histórico por imóvel.' : erroAmigavel(error, 'Não consegui salvar o histórico.')); return }
    setMsg(historicoForm.id ? 'Histórico atualizado.' : 'Ação registrada no histórico do imóvel.')
    setHistoricoForm({ id: 0, imovel_id: historicoForm.imovel_id, contrato_id: historicoForm.contrato_id, data_evento: hojeISO(), titulo: '', detalhe: '' })
    carregar()
  }
  async function removerHistorico(item: Row) {
    if (!await confirmarAcao(`Excluir este lançamento do histórico?\n\n${String(item.titulo ?? item.acao)}`)) return
    const { error } = await excluirHistorico(Number(item.id))
    if (error) { setErro(erroAmigavel(error, 'Não consegui excluir o lançamento.')); return }
    setMsg('Lançamento excluído do histórico.'); carregar()
  }
  function HistoricoImovel({ imovel }: { imovel: Row }) {
    const itens = historicoDoImovel(Number(imovel.id))
    const aberto = historicoImovelId === Number(imovel.id)
    return (
      <div className="historico-imovel" id={`historico-imovel-${String(imovel.id)}`}>
        <div className="page-head">
          <div><h3>Histórico do imóvel</h3><p className="muted">Toda ação relevante entra aqui automaticamente. Data, título e descrição podem ser corrigidos.</p></div>
          <div className="add-actions">
            <button type="button" className="btn-add btn-add-sec" onClick={() => setHistoricoImovelId(aberto ? null : Number(imovel.id))}>{aberto ? 'Fechar histórico' : `Ver histórico (${itens.length})`}</button>
            <button type="button" className="btn-add" onClick={() => novoHistorico(imovel)}>+ Registrar ação</button>
          </div>
        </div>
        {aberto && (
          <>
            <form onSubmit={salvarHistorico} className="form-grid form-premium historico-form">
              <label>Data<input type="date" required value={historicoForm.imovel_id === Number(imovel.id) ? historicoForm.data_evento : hojeISO()} onChange={(e) => setHistoricoForm({ ...historicoForm, imovel_id: Number(imovel.id), data_evento: e.target.value })} /></label>
              <label>Título<input required placeholder="Ex.: Visita realizada, reparo concluído…" value={historicoForm.imovel_id === Number(imovel.id) ? historicoForm.titulo : ''} onChange={(e) => setHistoricoForm({ ...historicoForm, imovel_id: Number(imovel.id), titulo: e.target.value })} /></label>
              <label className="campo-longo">Descrição<textarea placeholder="O que aconteceu, quem fez e qual o próximo passo…" value={historicoForm.imovel_id === Number(imovel.id) ? historicoForm.detalhe : ''} onChange={(e) => setHistoricoForm({ ...historicoForm, imovel_id: Number(imovel.id), detalhe: e.target.value })} /></label>
              <div className="form-actions">
                <button type="submit">{historicoForm.id && historicoForm.imovel_id === Number(imovel.id) ? 'Salvar alterações' : '+ Registrar no histórico'}</button>
                {historicoForm.id > 0 && <button type="button" onClick={() => novoHistorico(imovel)}>Cancelar edição</button>}
              </div>
            </form>
            {itens.length === 0 ? <p className="muted">Nenhuma ação registrada ainda para este imóvel.</p> : (
              <ol className="historico-timeline">
                {itens.map((item) => (
                  <li key={String(item.id)}>
                    <time>{formatarData(item.data_evento ?? item.created_at)}</time>
                    <div>
                      <strong>{String(item.titulo ?? item.acao ?? 'Ação registrada')}</strong>
                      {item.detalhe ? <p>{String(item.detalhe)}</p> : null}
                      <span className="muted">{String(item.origem ?? 'automatico') === 'manual' ? 'Registro manual' : 'Registro automático'}{item.usuario_nome ? ` • ${String(item.usuario_nome)}` : ''}</span>
                      <span className="acao-linha mt-8">
                        <button type="button" className="btn-sm" onClick={() => editarHistorico(item)}>Editar data/descrição</button>
                        <button type="button" className="btn-sm btn-danger" onClick={() => void removerHistorico(item)}>Excluir</button>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    )
  }

  // --- Atalhos "+ Novo…"  (UX SaaS): abrem o fluxo existente já no
  // formulário certo, com contexto preenchido e foco no campo. Nada
  // aqui salva, envia convite/cobrança ou liga lembrete sozinho. ---
  function irParaFormulario(id: string, campo?: string) {
    window.setTimeout(() => {
      const alvo = document.getElementById(id)
      alvo?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      const campoEl = campo
        ? document.querySelector<HTMLElement>(`#${id} [name="${campo}"]`)
        : alvo?.querySelector<HTMLElement>('input:not([type="checkbox"]):not([type="file"]), select, textarea')
      window.setTimeout(() => campoEl?.focus({ preventScroll: true }), 350)
    }, 60)
  }
  function abrirNovoImovel(proprietario = '') {
    cancelarEdicaoImovel()
    if (proprietario) setImovel({ ...IMOVEL_VAZIO, proprietario_nome: proprietario })
    setAba('Imóveis'); irParaFormulario('form-imovel', proprietario ? 'titulo' : undefined)
  }
  function abrirNovoProprietario(nome = '') {
    // Proprietário nasce ligado ao imóvel/contrato: abre o cadastro do
    // imóvel com o campo do proprietário em foco (sem entidade solta).
    cancelarEdicaoImovel()
    setImovel({ ...IMOVEL_VAZIO, proprietario_nome: nome })
    setAba('Imóveis'); irParaFormulario('form-imovel', 'proprietario_nome')
  }
  function abrirNovoCondominio(imovelExistente?: Row) {
    if (imovelExistente) { setAba('Imóveis'); editarImovel(imovelExistente); irParaFormulario('form-imovel', 'condominio'); return }
    cancelarEdicaoImovel(); setAba('Imóveis'); irParaFormulario('form-imovel', 'condominio')
  }
  function abrirNovoContrato(contexto: Partial<NovoContrato> = {}) {
    limparContrato(); setNovoContrato({ ...CONTRATO_VAZIO, ...contexto })
    setAba('Contratos'); irParaFormulario('form-contrato', contexto.inquilino_nome ? 'imovel_id' : contexto.locador_nome ? 'imovel_id' : undefined)
  }
  function abrirNovoInquilino(nome = '') { abrirNovoContrato(nome ? { inquilino_nome: nome } : {}) }
  function abrirNovaConta(contratoId = '') {
    setEditandoContaId(null)
    setNovaConta({ contrato_id: contratoId, tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO(), status: 'pendente', parte_inquilina: 0, parte_proprietario: 0, observacao: '' })
    setAba('Consumo'); irParaFormulario('form-conta-consumo')
  }
  function abrirNovaContaCondominio(contratoId = '') {
    setAvulsa({ contrato_id: contratoId, tipo: 'condominio', descricao: 'Condomínio', valor: 0, vencimento: hojeISO() })
    setAba('Financeiro'); irParaFormulario('form-cobranca-avulsa', 'valor')
  }
  function abrirNovoChamado(contratoId = '') {
    setNovaDemanda({ contrato_id: contratoId, tipo: 'manutencao', titulo: '', descricao: '', prioridade: 'media', responsavel_lei: '', responsavel_encaminhamento: '', destino_acompanhamento: '', data_direcionamento: '', protocolo_externo: '', data_abertura_externa: '', data_agendamento: '', data_agendamento_fim: '', prestador_nome: '', prestador_identificacao: '', contato_responsavel: '', observacao_acompanhamento: '', status_acompanhamento: 'registrado', proximo_passo: '', data_proximo_passo: '' })
    setAba('Demandas'); irParaFormulario('form-demanda')
  }
  function abrirNovoDocumento(contrato?: Row) {
    if (contrato) { setAnexoContratoId(String(contrato.id)); setAnexoInquilino(String(contrato.inquilino_nome ?? '')) }
    setAba('Anexos'); irParaFormulario('form-anexo')
  }
  function abrirNovoLaudo(tipo: 'entrada' | 'saida' = 'entrada') {
    setAba('Laudos de vistoria'); irParaFormulario(`laudo-${tipo}`)
  }

  function editarAssinatura(anexo: AnexoContrato) {
    limparMensagens()
    setAssinaturaEditandoId(anexo.id)
    setAssinaturaForm({
      assinatura_status: String(anexo.assinatura_status ?? 'assinado'),
      assinantes: String(anexo.assinantes ?? ''),
      assinatura_data: String(anexo.assinatura_data ?? ''),
      assinatura_plataforma: String(anexo.assinatura_plataforma ?? ''),
      assinatura_observacao: String(anexo.assinatura_observacao ?? ''),
    })
  }
  async function salvarAssinatura(e: React.FormEvent, anexo: AnexoContrato) {
    e.preventDefault(); limparMensagens()
    const { error } = await supabase.from('anexos_contrato').update({
      assinatura_status: assinaturaForm.assinatura_status,
      assinantes: assinaturaForm.assinantes.trim() || null,
      assinatura_data: assinaturaForm.assinatura_data || null,
      assinatura_plataforma: assinaturaForm.assinatura_plataforma.trim() || null,
      assinatura_observacao: assinaturaForm.assinatura_observacao.trim() || null,
    }).eq('id', anexo.id)
    if (error) return setErro(/assinatura_|assinantes/i.test(error.message)
      ? 'Para salvar a assinatura, rode a migration 0018 no Supabase.'
      : erroAmigavel(error, 'Não consegui salvar os dados da assinatura.'))
    await registrarAuditoria('editar', 'anexos_contrato', anexo.id, `Assinatura — ${anexo.nome_arquivo}`)
    setAssinaturaEditandoId(null); setMsg('Dados da assinatura salvos.'); carregarAnexos()
  }
  function novaParcelaCaucao(contrato: Row) {
    limparMensagens()
    setCaucaoForm({ id: 0, contrato_id: Number(contrato.id), descricao: 'Parcela da caução', valor: 0, data_prevista: hojeISO(), data_deposito: '', status: 'prevista', comprovante_anexo_id: '', comprovante_descricao: '', observacao: '' })
  }
  function editarParcelaCaucao(parcela: Row) {
    limparMensagens()
    setCaucaoForm({
      id: Number(parcela.id), contrato_id: Number(parcela.contrato_id),
      descricao: String(parcela.descricao ?? 'Parcela da caução'), valor: Number(parcela.valor ?? 0),
      data_prevista: String(parcela.data_prevista ?? ''), data_deposito: String(parcela.data_deposito ?? ''),
      status: String(parcela.status ?? 'prevista'),
      comprovante_anexo_id: parcela.comprovante_anexo_id ? String(parcela.comprovante_anexo_id) : '',
      comprovante_descricao: String(parcela.comprovante_descricao ?? ''), observacao: String(parcela.observacao ?? ''),
    })
  }
  async function salvarParcelaCaucao(e: React.FormEvent) {
    e.preventDefault(); limparMensagens()
    if (!caucaoForm.contrato_id) return setErro('Escolha o contrato da caução.')
    if (!(caucaoForm.valor > 0)) return setErro('Informe o valor da parcela da caução.')
    const payload = {
      contrato_id: caucaoForm.contrato_id,
      descricao: caucaoForm.descricao.trim() || 'Parcela da caução',
      valor: caucaoForm.valor,
      data_prevista: caucaoForm.data_prevista || null,
      data_deposito: caucaoForm.status === 'depositada' ? (caucaoForm.data_deposito || hojeISO()) : (caucaoForm.data_deposito || null),
      status: caucaoForm.status,
      comprovante_anexo_id: caucaoForm.comprovante_anexo_id ? Number(caucaoForm.comprovante_anexo_id) : null,
      comprovante_descricao: caucaoForm.comprovante_descricao.trim() || null,
      observacao: caucaoForm.observacao.trim() || null,
      updated_at: new Date().toISOString(),
    }
    const { error } = caucaoForm.id
      ? await supabase.from('caucao_parcelas').update(payload).eq('id', caucaoForm.id)
      : await supabase.from('caucao_parcelas').insert(payload)
    if (error) return setErro(/caucao_parcelas/i.test(error.message)
      ? 'Para controlar a caução em parcelas, rode a migration 0018 no Supabase.'
      : erroAmigavel(error, 'Não consegui salvar a parcela da caução.'))
    await registrarAuditoria(caucaoForm.id ? 'editar' : 'criar', 'caucao_parcelas', caucaoForm.id || undefined, `${payload.descricao} — ${formatarReais(payload.valor)}`)
    setCaucaoForm({ id: 0, contrato_id: 0, descricao: 'Parcela da caução', valor: 0, data_prevista: '', data_deposito: '', status: 'prevista', comprovante_anexo_id: '', comprovante_descricao: '', observacao: '' })
    setMsg('Parcela da caução salva. Nada foi cobrado nem enviado.'); carregar()
  }
  async function excluirParcelaCaucao(parcela: Row) {
    if (!(await confirmarAcao({ titulo: 'Excluir parcela da caução', mensagem: `Excluir "${String(parcela.descricao)}" de ${formatarReais(Number(parcela.valor ?? 0))}? O comprovante anexado não será apagado.`, confirmar: 'Excluir', perigo: true }))) return
    limparMensagens()
    const { error } = await supabase.from('caucao_parcelas').delete().eq('id', Number(parcela.id))
    if (error) return setErro(erroAmigavel(error, 'Não consegui excluir a parcela.'))
    await registrarAuditoria('excluir', 'caucao_parcelas', Number(parcela.id), String(parcela.descricao))
    setMsg('Parcela da caução excluída.'); carregar()
  }


  type ResultadoBusca = { id: string; tipo: string; titulo: string; detalhe: string; abrir: () => void }
  const resultadosBusca: ResultadoBusca[] = (() => {
    const termo = normalizarBusca(buscaGlobal.trim())
    if (termo.length < 2) return []
    const bate = (...partes: unknown[]) => normalizarBusca(partes.join(' ')).includes(termo)
    const resultados: ResultadoBusca[] = []
    for (const cliente of clientes) if (bate(cliente.nome, cliente.email, cliente.contato, [...cliente.papeis].join(' ')))
      resultados.push({ id: `cliente-${cliente.chave}`, tipo: 'Cliente', titulo: cliente.nome, detalhe: [...cliente.papeis].join(' • '), abrir: () => selecionarCliente(cliente.chave) })
    for (const imovel of imoveis) if (bate(imovel.titulo, imovel.endereco, imovel.bairro, imovel.cidade, imovel.proprietario_nome, imovel.matricula))
      resultados.push({ id: `imovel-${String(imovel.id)}`, tipo: 'Imóvel', titulo: String(imovel.titulo), detalhe: `${String(imovel.endereco ?? '')} • ${String(imovel.proprietario_nome ?? '')}`, abrir: () => { setAba('Imóveis'); setHistoricoImovelId(Number(imovel.id)) } })
    for (const contrato of contratos) if (bate(contrato.id, contrato.inquilino_nome, contrato.locador_nome, rotuloTipoContrato(tipoContrato(contrato)), contrato.codigo_portal))
      resultados.push({ id: `contrato-${String(contrato.id)}`, tipo: 'Contrato', titulo: `${rotuloTipoContrato(tipoContrato(contrato))} — ${String(contrato.inquilino_nome)}`, detalhe: `Proprietário: ${String(contrato.locador_nome)} • ${formatarReais(Number(contrato.aluguel ?? 0))}`, abrir: () => { setAba('Contratos'); editarContrato(contrato) } })
    for (const chamado of chamados) if (bate(chamado.protocolo, chamado.titulo, chamado.descricao, chamado.status))
      resultados.push({ id: `chamado-${String(chamado.id)}`, tipo: 'Chamado', titulo: `${String(chamado.protocolo)} — ${String(chamado.titulo)}`, detalhe: `${rotuloStatusChamado(chamado)} • ${rotuloDestinoChamado(chamado.destino_acompanhamento)}`, abrir: () => setAba('Chamados') })
    for (const anexo of anexos) if (bate(anexo.nome_arquivo, anexo.inquilino_nome, ROTULO_TIPO_ANEXO[anexo.tipo_documento], anexo.assinantes, anexo.assinatura_plataforma))
      resultados.push({ id: `anexo-${anexo.id}`, tipo: 'Documento', titulo: anexo.nome_arquivo, detalhe: `${ROTULO_TIPO_ANEXO[anexo.tipo_documento]} • ${anexo.inquilino_nome}`, abrir: () => selecionarCliente(normalizarBusca(anexo.inquilino_nome).trim() ? anexo.inquilino_nome.toLocaleLowerCase('pt-BR') : '') })
    for (const doc of documentosFinanceiros) if (bate(doc.descricao, doc.tipo, doc.competencia))
      resultados.push({ id: `docfin-${String(doc.id)}`, tipo: 'Documento', titulo: String(doc.descricao), detalhe: `${formatarReais(Number(doc.valor ?? 0))} • ${formatarData(doc.data)}`, abrir: () => setAba('Documentos & Relatórios') })
    for (const seguro of seguros) if (bate(seguro.numero_apolice, seguro.seguradora, seguro.observacao))
      resultados.push({ id: `seguro-${String(seguro.id)}`, tipo: 'Seguro', titulo: `Apólice ${String(seguro.numero_apolice ?? '')}`, detalhe: `${String(seguro.seguradora ?? '')} • ${estadoPagamentoSeguro(seguro).rotulo}`, abrir: () => setAba('Seguros') })
    return resultados.slice(0, 14)
  })()

  function renderMenuNovo() {
    const opcoes: { rotulo: string; descricao: string; acao: () => void }[] = [
      { rotulo: 'Imóvel', descricao: 'Cadastrar na carteira', acao: () => abrirNovoImovel() },
      { rotulo: 'Proprietário', descricao: 'Ligado ao imóvel', acao: () => abrirNovoProprietario() },
      { rotulo: 'Inquilino', descricao: 'Novo contrato de locação', acao: () => abrirNovoInquilino() },
      { rotulo: 'Condomínio', descricao: 'Dados/conta do condomínio', acao: () => abrirNovoCondominio() },
      { rotulo: 'Contrato', descricao: 'Locação, administração ou intermediação', acao: () => abrirNovoContrato() },
      { rotulo: 'Conta', descricao: 'Consumo ou conta a conferir', acao: () => abrirNovaConta() },
      { rotulo: 'Chamado', descricao: 'Manutenção/demanda', acao: () => abrirNovoChamado() },
      { rotulo: 'Documento', descricao: 'Anexar PDF/termo', acao: () => abrirNovoDocumento() },
      { rotulo: 'Laudo de entrada', descricao: 'Vistoria de entrada', acao: () => abrirNovoLaudo('entrada') },
      { rotulo: 'Laudo de saída', descricao: 'Vistoria de saída', acao: () => abrirNovoLaudo('saida') },
      { rotulo: 'Negócio em lote', descricao: 'Subir contratos juntos', acao: () => { setAba('Anexos'); irParaFormulario('form-anexo') } },
    ]
    return (
      <div className="menu-novo">
        <button type="button" className="btn-novo-compacto" aria-haspopup="menu" aria-expanded={menuNovoAberto}
          onClick={() => setMenuNovoAberto((v) => !v)}>+ Novo <span aria-hidden="true">▾</span></button>
        {menuNovoAberto && (
          <div className="menu-novo-opcoes" role="menu" aria-label="O que você quer cadastrar?">
            {opcoes.map((opcao) => (
              <button key={opcao.rotulo} type="button" role="menuitem"
                onClick={() => { setMenuNovoAberto(false); opcao.acao() }}>
                <strong>{opcao.rotulo}</strong><span>{opcao.descricao}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }


  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {perfil.nome} ({perfil.papel}{perfil.responsavel ? ' • responsável' : ''})</p>
          <div className="busca-global">
            <label className="sr-only" htmlFor="busca-global">Buscar imóvel, contrato, cliente, chamado ou documento</label>
            <input id="busca-global" type="search" autoComplete="off" placeholder="Buscar…" title="Buscar imóvel, cliente, chamado, contrato ou documento"
              value={buscaGlobal}
              onChange={(e) => { setBuscaGlobal(e.target.value); setBuscaAberta(true) }}
              onFocus={() => setBuscaAberta(true)}
              onBlur={() => window.setTimeout(() => setBuscaAberta(false), 180)}
              onKeyDown={(e) => { if (e.key === 'Escape') setBuscaAberta(false); if (e.key === 'Enter' && resultadosBusca[0]) { resultadosBusca[0].abrir(); setBuscaAberta(false) } }} />
            {buscaAberta && buscaGlobal.trim().length >= 2 && (
              <div className="busca-resultados" role="listbox" aria-label="Resultados da busca">
                {resultadosBusca.length === 0 ? <p>Nenhum resultado para “{buscaGlobal}”.</p> : resultadosBusca.map((r) => (
                  <button key={r.id} type="button" role="option" aria-selected="false"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { r.abrir(); setBuscaAberta(false); setBuscaGlobal('') }}>
                    <span>{r.tipo}</span><strong>{r.titulo}</strong><small>{r.detalhe}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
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
            {instalarPrompt && <button type="button" className="btn-ghost" onClick={() => { const promptInstalacao = instalarPrompt as Event & { prompt?: () => Promise<void> }; void promptInstalacao.prompt?.(); setInstalarPrompt(null) }}>Instalar app</button>}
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
        <div className="dashboard">
          <div className="dashboard-hero">
            <div>
              <p className="dashboard-eyebrow">Dashboard • {mesNome}</p>
              <h2>{saudacaoDia}, <span>{perfil.nome}</span></h2>
              <p className="boas-vindas-curta">
                Hoje: {chamadosBoardAbertos.length} chamado(s) aberto(s) • {pendenciasUnicas.filter((x) => x.data <= hoje).length} outra(s) pendência(s).
                {' '}Amanhã: {compromissosAmanha.length} compromisso(s).
                {chamadosAtrasados.length + agendaAtrasadasSemChamados > 0 ? ` ${chamadosAtrasados.length + agendaAtrasadasSemChamados} atrasado(s).` : ''}
              </p>
            </div>
            <div className="dashboard-actions dashboard-actions-compactas" aria-label="Ações rápidas">
              {renderMenuNovo()}
              <button type="button" className="btn-compacto" onClick={() => { window.scrollTo({ top: 0, behavior: 'smooth' }); window.setTimeout(() => document.getElementById('busca-global')?.focus(), 250) }}>Buscar</button>
              <button type="button" className="btn-compacto" onClick={() => setAba('Agenda')}>Agenda</button>
            </div>
          </div>
          <div className="dash-kpis" aria-label="Indicadores da operação">
            <button type="button" className="dash-kpi" onClick={() => setAba('Imóveis')}><span>Imóveis administrados</span><strong>{imoveis.length}</strong><small>{imoveisAlugados} alugado(s) • {contratosLocacaoAtivos.length} locação(ões) ativa(s)</small></button>
            <button type="button" className="dash-kpi manutencao" onClick={() => setAba('Chamados')}><span>Chamados abertos</span><strong>{chamadosBoardAbertos.length}</strong><small>{chamadosAguardando.length} aguardando responsável</small></button>
            <button type="button" className="dash-kpi aguardando" onClick={() => setAba('Chamados')}><span>Aguardando retorno</span><strong>{chamadosAguardando.length}</strong><small>Porto, proprietário, síndico ou prestador</small></button>
            <button type="button" className="dash-kpi alerta" onClick={() => setAba('Agenda')}><span>Atrasados / hoje</span><strong>{chamadosAtrasados.length + agendaAtrasadasSemChamados} / {agendaHoje}</strong><small>Amanhã: {compromissosAmanha.length} compromisso(s)</small></button>
            <button type="button" className="dash-kpi ok" onClick={() => setAba('Chamados')}><span>Concluídos / registro</span><strong>{chamadosBoardConcluidos.length}</strong><small>Sem ação pendente</small></button>
            <button type="button" className="dash-kpi dinheiro" onClick={() => setAba('Contratos')}><span>Intermediação prevista</span><strong>{formatarReais(intermediacaoTotal)}</strong><small>Valor total • vistoria {formatarReais(vistoriaTotal)}</small></button>
            <button type="button" className="dash-kpi dinheiro" onClick={() => setAba('Contratos')}><span>Administração / mês</span><strong>{formatarReais(taxaMensalPrevista)}</strong><small>A partir do 2º aluguel recebido</small></button>
            <button type="button" className="dash-kpi" onClick={() => setAba('Financeiro')}><span>A receber</span><strong>{formatarReais(totalReceber)}</strong><small>{cobrancas.filter((c) => c.status === 'pendente').length} cobrança(s) pendente(s) • envio {config?.geral_ativo ? 'LIGADO' : 'DESLIGADO'}</small></button>
          </div>
          <div className="dash-legenda" aria-label="Legenda de cores">
            <span><i className="cor-manutencao" />Manutenção aberta</span>
            <span><i className="cor-pendencia" />Pendência / atrasado</span>
            <span><i className="cor-aguardando" />Aguardando retorno</span>
            <span><i className="cor-concluido" />Concluído / registro</span>
          </div>
          <div className="dash-filtros" aria-label="Filtros do quadro da operação">
            <label>Imóvel
              <select value={filtroImovelDash} onChange={(e) => setFiltroImovelDash(e.target.value)}>
                <option value="todos">Todos ({imoveisComChamado.length})</option>
                {imoveisComChamado.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
              </select>
            </label>
            <div className="dash-filtro-cores" role="group" aria-label="Status e cor">
              {([['todos', 'Todos'], ['manutencao', 'Manutenção'], ['aguardando', 'Aguardando'], ['atrasado', 'Atrasado'], ['concluido', 'Concluído']] as const).map(([valor, rotulo]) => (
                <button key={valor} type="button" aria-pressed={filtroCorDash === valor} className={filtroCorDash === valor ? 'ativo' : ''} onClick={() => setFiltroCorDash(valor)}>{rotulo}</button>
              ))}
            </div>
            <label>Urgência
              <select value={filtroUrgenciaDash} onChange={(e) => setFiltroUrgenciaDash(e.target.value as typeof filtroUrgenciaDash)}>
                <option value="todas">Todas</option><option value="urgente_alta">Urgente / alta</option>
                <option value="media">Média</option><option value="baixa">Baixa</option>
              </select>
            </label>
            {(filtroImovelDash !== 'todos' || filtroCorDash !== 'todos' || filtroUrgenciaDash !== 'todas') && (
              <button type="button" className="btn-compacto" onClick={() => { setFiltroImovelDash('todos'); setFiltroCorDash('todos'); setFiltroUrgenciaDash('todas') }}>Limpar filtros</button>
            )}
            <span className="dash-filtro-resumo">{abertosFiltradosDash.length} aberto(s) • {concluidosFiltradosDash.length} concluído(s) no filtro</span>
          </div>
          {segurosNaoPagos.length > 0 && (
            <section className="seguro-alerta-dashboard" aria-label="Seguro com boleto não pago">
              {segurosNaoPagos.map((seguro) => (
                <div key={String(seguro.id)}>
                  <strong>Seguro — boleto não pago</strong>
                  <span>{resumoSeguro(seguro)}</span>
                  <span className="acao-linha">
                    {seguro.arquivo ? (<>
                      <button type="button" className="btn-sm btn-gold" onClick={() => void visualizarSeguroAdmin(seguro)}>Visualizar apólice</button>
                      <button type="button" className="btn-sm" onClick={() => void baixarSeguroAdmin(seguro)}>Baixar PDF</button>
                    </>) : <button type="button" className="btn-sm btn-gold" onClick={() => setAba('Seguros')}>Anexar PDF</button>}
                    <button type="button" className="btn-sm" onClick={() => setAba('Seguros')}>Abrir Seguros</button>
                  </span>
                </div>
              ))}
            </section>
          )}
          <section className="dash-board" aria-label="Quadro da operação">
            <div className="dash-coluna">
              <h3>Chamados por responsável <span>{abertosFiltradosDash.length}</span></h3>
              {aguardandoPorDestino.length === 0 ? <p className="muted">Nada aguardando neste filtro.</p> : aguardandoPorDestino.map((grupo) => {
                const chave = `destino:${grupo.id || 'sem-destino'}`; const aberto = grupoDashAberto(chave, grupo.itens); const limite = limiteGrupoDash(chave)
                const atrasadosGrupo = grupo.itens.filter(chamadoAtrasado).length
                return (
                  <div key={chave} className="dash-grupo">
                    <button type="button" className="dash-grupo-head aguardando" aria-expanded={aberto}
                      onClick={() => setGruposDashAbertos((atual) => ({ ...atual, [chave]: !aberto }))}>
                      <strong>{grupo.titulo}</strong>
                      <span>{atrasadosGrupo > 0 ? `${atrasadosGrupo} atrasado(s) • ` : ''}{grupo.itens.length} {aberto ? '▴' : '▾'}</span>
                    </button>
                    {aberto && (<>
                      {grupo.itens.slice(0, limite).map((c) => (
                        <button key={String(c.id)} type="button" className={`dash-item compacto ${corDoChamado(c)}`} onClick={() => setAba('Chamados')}>
                          <strong>{tituloCurtoPendencia(String(c.titulo ?? 'Chamado'))}</strong>
                          <small>{imovelDoChamado(c).titulo} • {rotuloStatusAcomp(c)}</small>
                        </button>
                      ))}
                      {grupo.itens.length > 4 && (
                        <button type="button" className="btn-compacto dash-ver-mais"
                          onClick={() => setLimitesGrupoDash((atual) => ({ ...atual, [chave]: limite >= grupo.itens.length ? 4 : limite + 6 }))}>
                          {limite >= grupo.itens.length ? 'Ver menos' : `Ver mais (${grupo.itens.length - limite} restantes)`}
                        </button>
                      )}
                    </>)}
                  </div>
                )
              })}
            </div>
            <div className="dash-coluna">
              <h3>Concluídos / registro <span>{concluidosFiltradosDash.length}</span></h3>
              {concluidosPorImovelDash.length === 0 ? <p className="muted">Nenhum concluído neste filtro.</p> : concluidosPorImovelDash.map((grupo) => {
                const chave = `concluidos:${grupo.id}`; const aberto = gruposDashAbertos[chave] ?? (chamados.length <= 12); const limite = limiteGrupoDash(chave)
                return (
                  <div key={chave} className="dash-grupo">
                    <button type="button" className="dash-grupo-head concluido" aria-expanded={aberto}
                      onClick={() => setGruposDashAbertos((atual) => ({ ...atual, [chave]: !aberto }))}>
                      <strong>{grupo.titulo}</strong><span>{grupo.itens.length} {aberto ? '▴' : '▾'}</span>
                    </button>
                    {aberto && (<>
                      {grupo.itens.slice(0, limite).map((c) => (
                        <button key={String(c.id)} type="button" className="dash-item concluido" onClick={() => setAba('Chamados')}>
                          <strong>{tituloCurtoPendencia(String(c.titulo ?? 'Chamado'))}</strong>
                          <small>{rotuloStatusAcomp(c)}{c.observacao_acompanhamento ? ` • ${String(c.observacao_acompanhamento)}` : ''}</small>
                        </button>
                      ))}
                      {grupo.itens.length > 4 && (
                        <button type="button" className="btn-compacto dash-ver-mais"
                          onClick={() => setLimitesGrupoDash((atual) => ({ ...atual, [chave]: limite >= grupo.itens.length ? 4 : limite + 6 }))}>
                          {limite >= grupo.itens.length ? 'Ver menos' : `Ver mais (${grupo.itens.length - limite} restantes)`}
                        </button>
                      )}
                    </>)}
                  </div>
                )
              })}
              <h3 className="dash-subtitulo">Agenda próxima</h3>
              {proximosEventos.length === 0 ? <p className="muted">Nenhum próximo compromisso.</p> : proximosEventos.map((e) => (
                <button key={e.id} type="button" className="dash-item compacto" onClick={() => setAba('Agenda')}><strong>{e.titulo}</strong><small>{formatarData(e.data)}{e.imovelTitulo ? ` • ${e.imovelTitulo}` : ''}</small></button>
              ))}
            </div>
          </section>
          <div className="dashboard-layout">
          <div className="dashboard-main">
          <section className="card pendencias-card" aria-label="Outras pendências">
            <div className="pendencias-head">
              <div>
                <button type="button" className="pendencias-toggle" aria-expanded={pendenciasExpandidas} onClick={() => setPendenciasExpandidas((v) => !v)}><h3>Outras pendências {pendenciasExpandidas ? "▴" : "▾"}</h3></button>
                <p className="muted">Chamados ficam no quadro acima. Aqui entram seguro, cobrança, laudo e contas. Toque no título para abrir.</p>
              </div>
              <span className="pendencias-total">{pendenciasUnicas.length}</span>
            </div>
            {!pendenciasExpandidas ? null : pendenciasFiltradas.length === 0 ? <p className="muted">Nenhuma pendência neste filtro.</p> : (<>
              <div className="pendencias-filtros" role="tablist" aria-label="Tipo de pendência">
                {([['todas', `Todas ${pendenciasUnicas.length}`], ['registro', `Registro ${pendenciasRegistro.length}`]] as const).map(([valor, rotulo]) => (
                  <button key={valor} type="button" role="tab" aria-selected={filtroPendencias === valor} className={filtroPendencias === valor ? 'ativo' : ''} onClick={() => { setFiltroPendencias(valor); setPendenciasLimite(12) }}>{rotulo}</button>
                ))}
              </div>
              <div className="pendencias-lista">
                {pendenciasFiltradas.slice(0, pendenciasLimite).map((item) => { const indice = pendenciasDashboard.findIndex((x) => x.id === item.id)
                  const aberto = pendenciaAberta === item.id
                  return (
                    <article key={item.id} className={`pendencia-item prioridade-${item.prioridade}${item.data < hoje ? ' atrasada' : ''}${aberto ? ' pendencia-aberta' : ''}`}>
                      <button type="button" className="pendencia-resumo" aria-expanded={aberto}
                        onClick={() => setPendenciaAberta(aberto ? '' : item.id)}>
                        <span className="pendencia-data">{item.data < hoje ? 'Atrasada' : item.data === hoje ? 'Hoje' : item.data === amanha ? 'Amanhã' : formatarData(item.data)}</span>
                        <span className="pendencia-texto"><strong>{tituloCurtoPendencia(item.titulo)}</strong>{item.subtitulo && <small>{item.subtitulo}</small>}</span>
                        <span className="pendencia-tag">{item.rotulo}</span>
                        <span aria-hidden="true">{aberto ? '▴' : '▾'}</span>
                      </button>
                      {aberto && (
                        <div className="pendencia-detalhe">
                          {item.detalhe.split('\n').filter(Boolean).slice(0, 8).map((linha, i) => <p key={i}>{linha}</p>)}
                          <div className="pendencia-controles">
                            <label>Prioridade
                              <select value={item.prioridade} onChange={(e) => definirPrioridadePendencia(item, e.target.value as typeof item.prioridade)}>
                                <option value="urgente">Urgente</option><option value="alta">Alta</option>
                                <option value="media">Média</option><option value="baixa">Baixa</option>
                              </select>
                            </label>
                            <button type="button" className="btn-sm" disabled={indice === 0} onClick={() => moverPendencia(indice, -1)}>↑ Mover</button>
                            <button type="button" className="btn-sm" disabled={indice === pendenciasDashboard.length - 1} onClick={() => moverPendencia(indice, 1)}>↓ Mover</button>
                            <button type="button" className="btn-sm btn-gold" onClick={() => setAba(item.aba)}>Abrir detalhes</button>
                            <button type="button" className="btn-sm" onClick={() => void resolverPendencia(item, 'resolvida')}>Resolver</button>
                            <button type="button" className="btn-sm btn-danger" onClick={() => void resolverPendencia(item, 'removida')}>Remover da lista</button>
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            </>)}
            {pendenciasExpandidas && pendenciasFiltradas.length > 12 && (
              <button type="button" className="btn-compacto pendencias-ver-mais"
                onClick={() => setPendenciasLimite((v) => v >= pendenciasFiltradas.length ? 12 : v + 12)}>
                {pendenciasLimite >= pendenciasFiltradas.length ? 'Ver menos' : `Ver mais (${pendenciasFiltradas.length - pendenciasLimite} restantes)`}
              </button>
            )}
          </section>
          <section className="card previsao-card" aria-label="Previsão de comissão e taxa">
            <button type="button" className="pendencias-toggle previsao-toggle" aria-expanded={previsaoExpandida} onClick={() => setPrevisaoExpandida((v) => !v)}>
              <h3>Previsão • comissão e taxa {previsaoExpandida ? '▴' : '▾'}</h3>
              <span>{formatarReais(intermediacaoTotal)} intermediação • {formatarReais(taxaMensalPrevista)}/mês adm.</span>
            </button>
            {previsaoExpandida && (
              <div className="previsao-detalhe">
                <p><strong>Intermediação prevista:</strong> {formatarReais(intermediacaoTotal)} — valor total do contrato, sem divisão interna.</p>
                {previsoesIntermediacao.map((x) => (
                  <div key={String(x.contrato.id)} className="previsao-locacao">
                    <p className="previsao-locacao-titulo">Locação do contrato {String(x.contrato.id)}{x.aluguel > 0 ? ` • aluguel ${formatarReais(x.aluguel)}/mês` : ''}</p>
                    <dl className="previsao-linhas">
                      <div><dt>Intermediação da locação</dt><dd>{formatarReais(x.total)}</dd></div>
                      <div><dt>Vistoria</dt><dd>{x.vistoria > 0 ? formatarReais(x.vistoria) : 'não registrada'}</dd></div>
                      <div className="previsao-subtotal"><dt>Total único previsto</dt><dd>{formatarReais(x.unicoTotal)}</dd></div>
                      <div><dt>Administração</dt><dd>{formatarReais(x.administracaoMensal)}/mês</dd></div>
                    </dl>
                    <p className="muted previsao-fonte">Administração a partir do 2º aluguel recebido. Fonte editável: observação e taxa do contrato.</p>
                  </div>
                ))}
                {vistoriaTotal > 0 && <p className="muted">Vistorias previstas no total: {formatarReais(vistoriaTotal)}.</p>}
                <p><strong>Administração mensal prevista:</strong> {formatarReais(taxaMensalPrevista)}/mês, a partir do 2º aluguel recebido de cada contrato.</p>
                <p><strong>Taxa já elegível agora:</strong> {formatarReais(taxaMes)}. Recebido de comissão/taxa: sem registro de baixa específico no sistema, por isso não invento valor.</p>
                <button type="button" className="btn-sm" onClick={() => setAba('Contratos')}>Editar fonte nos contratos</button>
              </div>
            )}
          </section>
          {imoveis.length > 0 && contratos.length === 0 && (
            <p className="proximo-passo">Próximo passo: cadastre o contrato do imóvel na aba Contratos.</p>
          )}
          {contratosLocacaoAtivos.length > 0 && cobrancas.filter((c) => c.status === 'pendente').length === 0 && (
            <p className="proximo-passo">Próximo passo: gere as cobranças do mês na aba Financeiro.</p>
          )}
          {cobrancas.some((c) => c.status === 'pendente') && (
            <p className="proximo-passo">Próximo passo: gere o Pix da cobrança na aba Pix direto e envie à inquilina.</p>
          )}
          <button type="button" className="dashboard-recolher" aria-expanded={resumoExpandido} onClick={() => setResumoExpandido((v) => !v)}>Resumo, atalhos e indicadores {resumoExpandido ? '▴' : '▾'}</button>
          {resumoExpandido && (<>
          <div className="kpi-grid">
            <button type="button" className="kpi kpi-clicavel" onClick={() => setAba('Contratos')}><p className="kpi-label">Aluguéis do mês</p><p className="kpi-value">{formatarReais(alugueisMes)}</p><p className="kpi-sub">{contratosLocacaoAtivos.length} contrato(s) de locação ativo(s)</p></button>
            <button type="button" className="kpi kpi-clicavel" onClick={() => setAba('Financeiro')}><p className="kpi-label">A receber</p><p className="kpi-value">{formatarReais(totalReceber)}</p><p className="kpi-sub">{cobrancas.filter((c) => c.status === 'pendente').length} cobrança(s) pendente(s)</p></button>
            <button type="button" className="kpi kpi-clicavel" onClick={() => setAba('Chamados')}><p className="kpi-label">Chamados abertos</p><p className="kpi-value">{chamadosAbertos.length}</p><p className="kpi-sub">Aguardando andamento</p></button>
            <button type="button" className="kpi kpi-clicavel" onClick={() => setAba('Agenda')}><p className="kpi-label">Próximos vencimentos</p><p className="kpi-value">{vencimentosFuturos.length}</p><p className="kpi-sub">{vencimentosFuturos.length > 0 ? `Próximo em ${formatarData(vencimentosFuturos[0].vencimento)}` : 'Nenhum vencimento próximo'}</p></button>
          </div>
          <div className="resumo-grid">
            <section className="card resumo-card">
              <h3>Resumo de tarefas</h3>
              <p className="muted">O que pede sua atenção agora, sem inventar número: tudo vem da agenda e dos chamados reais.</p>
              <div className="tarefa-grid">
                <button type="button" className="tarefa-box tarefa-hoje" onClick={() => setAba('Agenda')}><strong>{agendaHoje}</strong><span>Hoje</span></button>
                <button type="button" className="tarefa-box tarefa-atraso" onClick={() => setAba('Agenda')}><strong>{agendaAtrasadasSemChamados}</strong><span>Atrasadas</span></button>
                <button type="button" className="tarefa-box tarefa-chamado" onClick={() => setAba('Chamados')}><strong>{chamadosAbertos.length}</strong><span>Chamados abertos</span></button>
              </div>
              <p className="mt-12"><button type="button" className="btn-sm btn-gold" onClick={() => setAba('Agenda')}>Abrir agenda</button></p>
            </section>
            <section className="card resumo-card">
              <button type="button" className="titulo-clicavel" onClick={() => setAba('Imóveis')}><h3>Carteira de imóveis ›</h3></button>
              <div className="carteira-flex">
                <div className="donut" style={{ '--ocupacao': `${ocupacaoCarteira}%` } as React.CSSProperties} aria-label={`${ocupacaoCarteira}% da carteira alugada`}>
                  <div className="donut-centro"><strong>{imoveis.length}</strong><span>imóvel(is)</span></div>
                </div>
                <ul className="carteira-lista">
                  <li><span className="ponto-cor" style={{ background: 'var(--cyan)' }} />{imoveisAlugados} alugado(s) • {ocupacaoCarteira}%</li>
                  <li><span className="ponto-cor" style={{ background: '#dbe9ec' }} />{Math.max(0, imoveis.length - imoveisAlugados)} não alugado(s)</li>
                  <li><span className="ponto-cor" style={{ background: '#f59e0b' }} />{contratosAtivos.length} contrato(s) ativo(s)</li>
                </ul>
              </div>
            </section>
          </div>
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
          <div className="painel painel-fluxo">
            <h3>Fluxo rápido</h3>
            <p className="muted">Novo negócio: suba os PDFs em lote, revise uma vez e abra a pasta em Clientes. Envio automático: <strong>{config?.geral_ativo ? 'LIGADO' : 'DESLIGADO'}</strong>. Cadastrar ou editar não envia convite, cobrança nem notificação.</p>
            <div className="acao-linha dashboard-actions-compactas">
              <button type="button" className="btn-compacto" onClick={() => { setAba('Anexos'); irParaFormulario('form-anexo') }}>Subir PDFs em lote</button>
              <button type="button" className="btn-compacto" onClick={() => setAba('Clientes')}>Clientes</button>
              <button type="button" className="btn-compacto" onClick={() => setAba('Agenda')}>Agenda</button>
            </div>
          </div>
          <div className="mini-grid">
            <div className="mini-stat"><p className="mini-value">{formatarReais(totalRecebido)}</p><p className="mini-label">Recebido (cobranças pagas / baixadas)</p></div>
            <div className="mini-stat"><p className="mini-value">{formatarReais(taxaMes)}</p><p className="mini-label">Sua taxa do mês (só a partir do 2º aluguel)</p></div>
            <div className="mini-stat"><p className="mini-value">{imoveis.length}</p><p className="mini-label">Imóveis ({imoveis.filter((i) => i.status === 'alugado').length} alugado(s))</p></div>
            <div className="mini-stat"><p className="mini-value">{contratosAtivos.length}</p><p className="mini-label">Contratos ativos</p></div>
            <div className="mini-stat"><p className="mini-value">{chamadosAbertos.length}</p><p className="mini-label">Chamados abertos</p></div>
            <div className="mini-stat"><p className="mini-value">{consumoPendente.length}</p><p className="mini-label">Contas de consumo pendentes</p></div>
            <div className="mini-stat"><p className="mini-value">{cobrancas.filter((c) => c.status === 'pendente').length}</p><p className="mini-label">Cobranças pendentes</p></div>
            <div className="mini-stat"><p className="mini-value">{boletos.filter((b) => b.status === 'ativo').length}</p><p className="mini-label">Pix ativos</p></div>
          </div>
          {grafico.length > 0 && (
            <section className="accounting-card">
              <h3>Contabilidade • Previsto × Recebido</h3>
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
              <p className="muted">Ciano = previsto • Verde-petróleo = recebido</p>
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
                  {chamadosAbertos.slice(0, 5).map((c) => <li key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — <StatusBadge valor={statusAcompanhamentoDe(c)} rotulo={rotuloStatusChamado(c)} /></li>)}
                </ul>
              )}
              <p className="muted">Taxa de administração: 10% — só a partir do 2º aluguel recebido (configurável por contrato). Exemplo — taxa: {taxaAdministracao(1000, 1).explicacao} | {taxaAdministracao(1000, 2).explicacao}</p>
            </section>
          </div>
          </>)}
          </div>
          <aside className={`dashboard-rail${railExpandido ? ' expandido' : ' recolhido'}`} aria-label="Agenda e atividades recentes"><button type="button" className="dashboard-recolher" aria-expanded={railExpandido} onClick={() => setRailExpandido((v) => !v)}>Agenda e atividades {railExpandido ? '▴' : '▾'}</button>
            <section className="card hoje-card">
              <p className="rail-data">Hoje • {formatarData(hoje)}</p>
              <h3>Agenda e próximos passos</h3>
              <p>{agendaHoje} compromisso(s) hoje • {agendaAtrasadasSemChamados} atrasado(s) sem contar chamados agendados/em andamento</p>
              {proximosEventos.length === 0 ? <p className="muted">Nenhum próximo compromisso pendente.</p> : (
                <ul className="rail-lista">
                  {proximosEventos.map((e) => (
                    <li key={e.id}>
                      <button type="button" className={`rail-item rail-clicavel${e.data < hoje ? ' alerta' : ''}`} onClick={() => setAba('Agenda')}>
                        <strong>{e.titulo}</strong>
                        <span>{formatarData(e.data)}{e.imovelTitulo ? ` • ${e.imovelTitulo}` : ''}{e.inquilinoNome ? ` • ${e.inquilinoNome}` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="btn-sm btn-gold" onClick={() => setAba('Agenda')}>Abrir agenda completa</button>
            </section>
            <section className="card">
              <h3>Próximos vencimentos</h3>
              {proximosVencimentos.length === 0 ? <p className="muted">Nenhuma cobrança pendente gerada. Nada é enviado automaticamente.</p> : (
                <ul className="rail-lista">
                  {proximosVencimentos.map((c) => (
                    <li key={c.id as number}>
                      <button type="button" className="rail-item rail-clicavel ouro" onClick={() => setAba('Financeiro')}>
                        <strong>{formatarReais(Number(c.valor))}</strong>
                        <span>{String(c.descricao)} • vence {formatarData(c.vencimento)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card">
              <h3>Atividades recentes</h3>
              {atividadesRecentes.length === 0 ? <p className="muted">Nenhuma ação registrada ainda.</p> : (
                <ul className="rail-lista">
                  {atividadesRecentes.map((a, idx) => (
                    <li key={String(a.id ?? idx)}>
                      <button type="button" className="rail-item rail-clicavel" onClick={() => setAba('Auditoria')}>
                        <strong>{String(a.titulo ?? a.acao ?? 'Ação registrada')}</strong>
                        <span>{String(a.detalhe ?? a.entidade ?? '')}{a.created_at ? ` • ${formatarData(a.created_at)}` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="btn-sm" onClick={() => setAba('Auditoria')}>Ver auditoria</button>
            </section>
          </aside>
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


      {aba === 'Clientes' && (
        <section>
          <h2 className="page-title">Clientes</h2>
          <p className="muted">Proprietários e inquilinos reunidos automaticamente a partir dos contratos. Clique em uma pessoa para abrir a pasta completa. Nada aqui envia mensagem, convite ou cobrança.</p>
          <div className="acao-linha add-actions">
            <button className="btn-add" onClick={() => abrirNovoProprietario()}>+ Novo proprietário</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoInquilino()}>+ Novo inquilino</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoImovel()}>+ Novo imóvel</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoCondominio()}>+ Novo condomínio</button>
            <button className="btn-gold" onClick={() => setAba('Anexos')}>Cadastrar negócio em lote</button>
            <span className="muted">Suba locação, administração, intermediação e termo de uma vez.</span>
          </div>
          <label className="campo-longo mt-12">Buscar cliente, imóvel ou contato
            <input placeholder="Ex.: Suelyn, Claudio, Algodoeiro…" value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} />
          </label>
          {clientesFiltrados.length === 0 ? (
            <p className="muted mt-12">Nenhum cliente ainda. Cadastre o negócio em lote na aba Anexos ou crie imóvel e contrato manualmente.</p>
          ) : (
            <div className="cliente-grid mt-12">
              {clientesFiltrados.map((cliente) => (
                <button
                  key={cliente.chave}
                  type="button"
                  className={`cliente-card${clienteDetalhe?.chave === cliente.chave ? ' cliente-card-ativo' : ''}`}
                  onClick={() => selecionarCliente(clienteDetalhe?.chave === cliente.chave ? '' : cliente.chave)}
                >
                  <strong>{cliente.nome}</strong>
                  <span>{[...cliente.papeis].join(' • ')}</span>
                  <span>{cliente.contratos.length} contrato(s) • {cliente.imoveis.length} imóvel(is) • {cliente.anexos.length} anexo(s)</span>
                  {cliente.imoveis[0] && <span>{String(cliente.imoveis[0].titulo)}</span>}
                </button>
              ))}
            </div>
          )}
          {clienteDetalhe && (
            <div className="painel mt-16">
              <h3>{clienteDetalhe.nome}</h3>
              <p className="muted">{[...clienteDetalhe.papeis].join(' • ')}{clienteDetalhe.email ? ` • ${clienteDetalhe.email}` : ''}{clienteDetalhe.contato ? ` • ${clienteDetalhe.contato}` : ''}</p>
              <h3>Imóveis</h3>
              {clienteDetalhe.imoveis.length === 0 ? <p className="muted">Nenhum imóvel vinculado.</p> : (
                <ul className="section-list">
                  {clienteDetalhe.imoveis.map((i) => (
                    <li key={String(i.id)}>
                      <strong>{String(i.titulo)}</strong> — {String(i.endereco)} — condomínio vence dia {Number(i.condominio_dia_vencimento ?? 10)}; IPTU {formatarReais(Number(i.iptu_mensal ?? 0))} em {rotuloMesesIptu(i.iptu_meses)}
                      <span className="acao-linha mt-8">
                        <button className="btn-sm" onClick={() => { setAba('Imóveis'); editarImovel(i) }}>Editar imóvel</button>
                        <button className="btn-sm btn-add-inline" onClick={() => abrirNovoCondominio(i)}>+ Condomínio</button>
                        <button className="btn-sm btn-add-inline" onClick={() => abrirNovoContrato({ imovel_id: String(i.id), locador_nome: String(i.proprietario_nome ?? '') })}>+ Novo contrato</button>
                        <button className="btn-sm btn-danger" onClick={() => void excluirImovel(i)}>Excluir imóvel</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {clienteDetalhe.imoveis.map((i) => <div key={`hist-${String(i.id)}`}>{HistoricoImovel({ imovel: i })}</div>)}
              <h3>Contratos</h3>
              {clienteDetalhe.contratos.length === 0 ? <p className="muted">Nenhum contrato vinculado.</p> : (
                <ul className="section-list">
                  {clienteDetalhe.contratos.map((c) => (
                    <li key={String(c.id)}>
                      <strong>{rotuloTipoContrato(tipoContrato(c))}</strong> — {formatarData(c.inicio)} a {formatarData(c.fim)} — aluguel {formatarReais(Number(c.aluguel ?? 0))}, vencimento dia {Number(c.dia_vencimento ?? 12)} — <StatusBadge valor={String(c.status)} rotulo={ROTULO_STATUS[String(c.status)] ?? String(c.status)} />
                      <span className="muted"> • lembretes {c.lembretes_ativos ? 'ligados no contrato' : 'desligados'}</span>
                      <span className="acao-linha mt-8">
                        <button className="btn-sm" onClick={() => { setAba('Contratos'); editarContrato(c) }}>Editar contrato</button>
                        <button className="btn-sm btn-danger" onClick={() => void excluirContrato(c)}>Excluir contrato</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <h3>Assinaturas dos documentos</h3>
              <p className="muted">Documento só entra aqui depois de assinado. Registre quem assinou, quando e em qual plataforma; tudo pode ser corrigido depois.</p>
              {clienteDetalhe.anexos.length === 0 && clienteDetalhe.laudos.length === 0 ? (
                <p className="muted">Nenhum documento assinado nesta pasta ainda.</p>
              ) : (
                <ul className="section-list assinatura-lista">
                  {clienteDetalhe.anexos.map((a) => (
                    <li key={`assinatura-${a.id}`}>
                      <strong>{ROTULO_TIPO_ANEXO[a.tipo_documento]}</strong> — {a.nome_arquivo}
                      <span className="assinatura-resumo">
                        {' '}• {String(a.assinatura_status ?? 'assinado') === 'assinado' ? 'Assinado' : String(a.assinatura_status) === 'aguardando_assinatura' ? 'Aguardando assinatura' : 'Assinatura não aplicável'}
                        {a.assinantes ? ` por ${a.assinantes}` : ''}
                        {a.assinatura_data ? ` em ${formatarData(a.assinatura_data)}` : ''}
                        {a.assinatura_plataforma ? ` • ${a.assinatura_plataforma}` : ''}
                      </span>
                      {a.assinatura_observacao ? <span className="muted"> — {a.assinatura_observacao}</span> : null}
                      <span className="acao-linha mt-8">
                        <button type="button" className="btn-sm" onClick={() => void baixarAnexoClick(a)}>Baixar PDF</button>
                        <button type="button" className="btn-sm" onClick={() => editarAssinatura(a)}>Editar assinatura</button>
                      </span>
                      {assinaturaEditandoId === a.id && (
                        <form onSubmit={(e) => void salvarAssinatura(e, a)} className="form-grid form-premium assinatura-form">
                          <label>Status
                            <select value={assinaturaForm.assinatura_status} onChange={(e) => setAssinaturaForm({ ...assinaturaForm, assinatura_status: e.target.value })}>
                              <option value="assinado">Assinado</option>
                              <option value="aguardando_assinatura">Aguardando assinatura</option>
                              <option value="nao_aplicavel">Não aplicável</option>
                            </select>
                          </label>
                          <label>Assinantes<input placeholder="Ex.: Claudio, Laís, Suelyn e Lucas" value={assinaturaForm.assinantes} onChange={(e) => setAssinaturaForm({ ...assinaturaForm, assinantes: e.target.value })} /></label>
                          <label>Data da assinatura<input type="date" value={assinaturaForm.assinatura_data} onChange={(e) => setAssinaturaForm({ ...assinaturaForm, assinatura_data: e.target.value })} /></label>
                          <label>Plataforma<input placeholder="Ex.: D4Sign, ZapSign, GOV.BR, papel" value={assinaturaForm.assinatura_plataforma} onChange={(e) => setAssinaturaForm({ ...assinaturaForm, assinatura_plataforma: e.target.value })} /></label>
                          <label className="campo-longo">Observação<textarea rows={2} value={assinaturaForm.assinatura_observacao} onChange={(e) => setAssinaturaForm({ ...assinaturaForm, assinatura_observacao: e.target.value })} /></label>
                          <div className="form-actions">
                            <button type="submit">Salvar assinatura</button>
                            <button type="button" onClick={() => setAssinaturaEditandoId(null)}>Cancelar</button>
                          </div>
                        </form>
                      )}
                    </li>
                  ))}
                  {clienteDetalhe.laudos.map((l) => (
                    <li key={`assinatura-laudo-${String(l.id)}`}>
                      <strong>Laudo de {String(l.tipo) === 'entrada' ? 'entrada' : 'saída'}{l.numero ? ` nº ${String(l.numero)}` : ''}</strong>
                      <span className="assinatura-resumo"> • <StatusBadge valor={String(l.status)} rotulo={ROTULO_STATUS[String(l.status)] ?? String(l.status)} />
                      {l.data_assinatura ? ` • assinado em ${formatarData(l.data_assinatura)}` : ''}</span>
                      <span className="acao-linha mt-8"><button type="button" className="btn-sm" onClick={() => setAba('Laudos de vistoria')}>Editar no laudo</button></span>
                    </li>
                  ))}
                </ul>
              )}

              <h3>Caução em parcelas</h3>
              {!caucaoPronta && <p className="aviso">Para salvar as parcelas, rode a migration 0018 no Supabase. A tela já mostra o total do contrato.</p>}
              {clienteDetalhe.contratos.filter((c) => ehLocacao(c) && (Number(c.caucao_valor ?? 0) > 0 || clienteDetalhe.caucao.some((x) => Number(x.contrato_id) === Number(c.id)))).length === 0 ? (
                <p className="muted">Nenhum contrato de locação com caução nesta pasta.</p>
              ) : clienteDetalhe.contratos.filter((c) => ehLocacao(c) && (Number(c.caucao_valor ?? 0) > 0 || clienteDetalhe.caucao.some((x) => Number(x.contrato_id) === Number(c.id)))).map((contrato) => {
                const parcelas = clienteDetalhe.caucao.filter((x) => Number(x.contrato_id) === Number(contrato.id))
                const { total, depositado, falta, excedente } = resumoCaucao(contrato, parcelas)
                return (
                  <div key={`caucao-${String(contrato.id)}`} className="caucao-bloco">
                    <p><strong>Contrato {String(contrato.id)} — {String(contrato.inquilino_nome)}</strong></p>
                    <div className="caucao-resumo">
                      <span>Total <strong>{formatarReais(total)}</strong></span>
                      <span>Depositado <strong>{formatarReais(depositado)}</strong></span>
                      <span>Falta <strong>{formatarReais(falta)}</strong></span>{excedente > 0 && <span>Excedente <strong>{formatarReais(excedente)}</strong></span>}
                    </div>
                    {parcelas.length === 0 ? <p className="muted">Nenhuma parcela registrada ainda. Adicione os depósitos com data e comprovante.</p> : (
                      <ul className="section-list">
                        {parcelas.map((parcela) => {
                          const comprovante = anexos.find((a) => a.id === Number(parcela.comprovante_anexo_id))
                          return (
                            <li key={String(parcela.id)}>
                              <strong>{String(parcela.descricao)}</strong> — {formatarReais(Number(parcela.valor ?? 0))}
                              {' '}• {String(parcela.status) === 'depositada' ? `depositada em ${formatarData(parcela.data_deposito)}` : String(parcela.status) === 'cancelada' ? 'cancelada' : `prevista para ${formatarData(parcela.data_prevista)}`}
                              {parcela.comprovante_descricao ? <span> • comprovante: {String(parcela.comprovante_descricao)}</span> : null}
                              {comprovante ? <span> • arquivo: {comprovante.nome_arquivo}</span> : null}
                              {parcela.observacao ? <span className="muted"> — {String(parcela.observacao)}</span> : null}
                              <span className="acao-linha mt-8">
                                {comprovante && <button type="button" className="btn-sm" onClick={() => void baixarAnexoClick(comprovante)}>Baixar comprovante</button>}
                                <button type="button" className="btn-sm" onClick={() => editarParcelaCaucao(parcela)}>Editar</button>
                                <button type="button" className="btn-sm btn-danger" onClick={() => void excluirParcelaCaucao(parcela)}>Excluir</button>
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <div className="acao-linha mt-8">
                      <button type="button" className="btn-sm btn-add-inline" onClick={() => novaParcelaCaucao(contrato)}>+ Parcela da caução</button>
                      <button type="button" className="btn-sm" onClick={() => abrirNovoDocumento(contrato)}>+ Comprovante em PDF</button>
                    </div>
                    {caucaoForm.contrato_id === Number(contrato.id) && (
                      <form onSubmit={(e) => void salvarParcelaCaucao(e)} className="form-grid form-premium caucao-form">
                        <label>Descrição<input required value={caucaoForm.descricao} onChange={(e) => setCaucaoForm({ ...caucaoForm, descricao: e.target.value })} /></label>
                        <label>Valor (R$)<input required type="number" min={0} step="0.01" value={caucaoForm.valor || ''} onChange={(e) => setCaucaoForm({ ...caucaoForm, valor: Number(e.target.value) || 0 })} /></label>
                        <label>Status
                          <select value={caucaoForm.status} onChange={(e) => setCaucaoForm({ ...caucaoForm, status: e.target.value })}>
                            <option value="prevista">Prevista</option>
                            <option value="depositada">Depositada</option>
                            <option value="pendente">Pendente</option>
                            <option value="cancelada">Cancelada</option>
                          </select>
                        </label>
                        <label>Data prevista<input type="date" value={caucaoForm.data_prevista} onChange={(e) => setCaucaoForm({ ...caucaoForm, data_prevista: e.target.value })} /></label>
                        <label>Data do depósito<input type="date" value={caucaoForm.data_deposito} onChange={(e) => setCaucaoForm({ ...caucaoForm, data_deposito: e.target.value })} /></label>
                        <label>Comprovante anexado
                          <select value={caucaoForm.comprovante_anexo_id} onChange={(e) => setCaucaoForm({ ...caucaoForm, comprovante_anexo_id: e.target.value })}>
                            <option value="">Sem arquivo / só descrição</option>
                            {anexos.filter((a) => Number(a.contrato_id) === Number(contrato.id) || a.tipo_documento === 'comprovante_caucao').map((a) => (
                              <option key={a.id} value={String(a.id)}>{ROTULO_TIPO_ANEXO[a.tipo_documento]} — {a.nome_arquivo}</option>
                            ))}
                          </select>
                        </label>
                        <label>Descrição do comprovante<input placeholder="Ex.: Pix recebido, comprovante no WhatsApp" value={caucaoForm.comprovante_descricao} onChange={(e) => setCaucaoForm({ ...caucaoForm, comprovante_descricao: e.target.value })} /></label>
                        <label className="campo-longo">Observação<textarea rows={2} value={caucaoForm.observacao} onChange={(e) => setCaucaoForm({ ...caucaoForm, observacao: e.target.value })} /></label>
                        <div className="form-actions">
                          <button type="submit">{caucaoForm.id ? 'Salvar parcela' : 'Adicionar parcela'}</button>
                          <button type="button" onClick={() => setCaucaoForm({ id: 0, contrato_id: 0, descricao: 'Parcela da caução', valor: 0, data_prevista: '', data_deposito: '', status: 'prevista', comprovante_anexo_id: '', comprovante_descricao: '', observacao: '' })}>Cancelar</button>
                        </div>
                      </form>
                    )}
                  </div>
                )
              })}

              <h3>Documentos e apólices</h3>
              <p className="muted">{clienteDetalhe.anexos.length} anexo(s) • {clienteDetalhe.laudos.length} laudo(s) de vistoria • {clienteDetalhe.seguros.length} apólice(s) • {clienteDetalhe.cobrancas.length} cobrança(s) • {clienteDetalhe.chamados.length} chamado(s)</p>
              {clienteDetalhe.anexos.length > 0 && (
                <ul className="section-list">
                  {clienteDetalhe.anexos.map((a) => (
                    <li key={a.id}>{ROTULO_TIPO_ANEXO[a.tipo_documento]} — {a.nome_arquivo} <button className="btn-sm" onClick={() => void baixarAnexoClick(a)}>Baixar</button></li>
                  ))}
                </ul>
              )}
              {clienteDetalhe.laudos.length > 0 && (
                <ul className="section-list">
                  {clienteDetalhe.laudos.map((l) => (
                    <li key={String(l.id)}>
                      <strong>Laudo de {String(l.tipo) === 'entrada' ? 'entrada' : 'saída'}{l.numero ? ` nº ${String(l.numero)}` : ''}</strong>
                      {' '}— vistoria {formatarData(l.data_vistoria)} — <StatusBadge valor={String(l.status)} rotulo={ROTULO_STATUS[String(l.status)] ?? String(l.status)} />
                      {String(l.tipo) === 'entrada' && l.prazo_contestacao ? <span> • apontamentos até {formatarData(l.prazo_contestacao)}{l.contestacao_recebida_em ? `, recebidos em ${formatarData(l.contestacao_recebida_em)}` : ''}</span> : null}
                      {l.anexo_id ? <span> • PDF vinculado</span> : <span> • sem PDF vinculado ainda</span>}
                    </li>
                  ))}
                </ul>
              )}
              {clienteDetalhe.seguros.length > 0 && (
                <ul className="section-list">
                  {clienteDetalhe.seguros.map((seguro) => (
                    <li key={String(seguro.id)}>
                      {resumoSeguro(seguro)}
                      <span className="acao-linha mt-8">
                        {seguro.arquivo ? (<>
                          <button type="button" className="btn-sm btn-gold" onClick={() => void visualizarSeguroAdmin(seguro)}>Visualizar apólice</button>
                          <button type="button" className="btn-sm" onClick={() => void baixarSeguroAdmin(seguro)}>Baixar PDF</button>
                        </>) : <button type="button" className="btn-sm btn-gold" onClick={() => setAba('Seguros')}>Anexar PDF</button>}
                        <button type="button" className="btn-sm" onClick={() => setAba('Seguros')}>Abrir Seguros</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <h3>Contas e espaços</h3>
              <p className="muted">{clienteDetalhe.documentos.length} conta(s) de controle • {clienteDetalhe.contas.length} conta(s) de consumo • {clienteDetalhe.chamados.length} chamado(s) de manutenção/apontamentos. Nada aqui gera cobrança ou envio sozinho.</p>
              {clienteDetalhe.documentos.length > 0 && (
                <ul className="section-list">
                  {clienteDetalhe.documentos.map((d) => (
                    <li key={String(d.id)}><strong>{formatarReais(Number(d.valor ?? 0))}</strong> — {String(d.descricao)} <span className="muted">({formatarData(d.data)})</span></li>
                  ))}
                </ul>
              )}
              {clienteDetalhe.contas.length > 0 && (
                <ul className="section-list">
                  {clienteDetalhe.contas.map((c) => (
                    <li key={String(c.id)}><strong>{ROTULO_TIPO_GERAL[String(c.tipo)] ?? String(c.tipo)} {String(c.competencia ?? '')}</strong> — {formatarReais(Number(c.valor_total ?? 0))}, venc. {formatarData(c.vencimento)} — <StatusBadge valor={String(c.status)} rotulo={ROTULO_STATUS[String(c.status)] ?? String(c.status)} />{c.observacao ? <span> — {String(c.observacao)}</span> : null}</li>
                  ))}
                </ul>
              )}
              <div className="acao-linha add-actions">
                <button className="btn-add btn-add-sec" onClick={() => abrirNovoChamado(clienteDetalhe.contratos.find((c) => ehLocacao(c)) ? String(clienteDetalhe.contratos.find((c) => ehLocacao(c))!.id) : '')}>+ Novo chamado</button>
                <button className="btn-add btn-add-sec" onClick={() => abrirNovaConta(clienteDetalhe.contratos.find((c) => ehLocacao(c)) ? String(clienteDetalhe.contratos.find((c) => ehLocacao(c))!.id) : '')}>+ Nova conta</button>
                <button className="btn-add btn-add-sec" onClick={() => abrirNovoDocumento(clienteDetalhe.contratos.find((c) => ehLocacao(c)))}>+ Novo documento</button>
                <button onClick={() => setAba('Chamados')}>Manutenção</button>
                <button onClick={() => setAba('Consumo')}>Contas de consumo</button>
                <button onClick={() => setAba('Documentos & Relatórios')}>Documentos e contas</button>
                <button onClick={() => setAba('Anexos')}>Abrir anexos</button>
                <button onClick={() => setAba('Laudos de vistoria')}>Abrir laudos</button>
                <button onClick={() => setAba('Seguros')}>Abrir seguros</button>
                <button onClick={() => selecionarCliente('')}>Fechar pasta</button>
              </div>
            </div>
          )}
        </section>
      )}

      {aba === 'Imóveis' && (
        <section>
          <div className="page-head"><h2 className="page-title">Imóveis</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoImovel()}>+ Novo imóvel</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoProprietario()}>+ Novo proprietário</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoCondominio()}>+ Novo condomínio</button>
          </div></div>
          <p className="muted">Cadastre cada imóvel com o tipo certo — apartamento, casa, galpão, terreno… Depois do imóvel, o próximo passo é o contrato, na aba Contratos.</p>
          <Tabela linhas={imoveis} colunas={['id', 'titulo', 'tipo', 'endereco', 'proprietario_nome', 'aluguel', 'condominio', 'iptu_mensal', 'area_privativa', 'ativo', 'status']} vazio="Nenhum imóvel cadastrado. Use o formulário abaixo para cadastrar o primeiro."
            acoes={(i) => (
              <>
                <label className="check" title={i.ativo !== false ? 'Desligar: o imóvel fica marcado como inativo' : 'Ligar: o imóvel volta a ativo'}>
                  <input type="checkbox" checked={i.ativo !== false} onChange={() => void alternarAtivoImovel(i)} /> Ativo
                </label>
                <button className="btn-sm" onClick={() => editarImovel(i)}>Editar</button>
                <button className="btn-sm btn-add-inline" onClick={() => abrirNovoCondominio(i)}>+ Condomínio</button>
                <button className="btn-sm btn-add-inline" onClick={() => abrirNovoContrato({ imovel_id: String(i.id), locador_nome: String(i.proprietario_nome ?? '') })}>+ Contrato</button>
                <button className="btn-sm" onClick={() => setHistoricoImovelId(historicoImovelId === Number(i.id) ? null : Number(i.id))}>Histórico</button>
                <button className="btn-sm btn-danger" onClick={() => void excluirImovel(i)}>Excluir</button>
              </>
            )}
          />
          {imoveis.filter((i) => Number(i.id) === historicoImovelId).map((i) => <div key={`hist-imovel-${String(i.id)}`}>{HistoricoImovel({ imovel: i })}</div>)}
          {seguros.length > 0 && (
            <section className="imovel-seguros" aria-label="Seguros dos imóveis">
              <h3>Seguro do imóvel</h3>
              {seguros.map((seguro) => {
                const contratoSeguro = contratos.find((c) => Number(c.id) === Number(seguro.contrato_id))
                const imovelSeguro = imoveis.find((i) => Number(i.id) === Number(seguro.imovel_id ?? contratoSeguro?.imovel_id))
                return (
                  <article key={String(seguro.id)} className="seguro-card">
                    <strong>{imovelSeguro ? String(imovelSeguro.titulo) : 'Imóvel não vinculado'}</strong>
                    <p>{resumoSeguro(seguro)}</p>
                    <div className="acao-linha">
                      {seguro.arquivo ? (<>
                        <button type="button" className="btn-sm btn-gold" onClick={() => void visualizarSeguroAdmin(seguro)}>Visualizar apólice</button>
                        <button type="button" className="btn-sm" onClick={() => void baixarSeguroAdmin(seguro)}>Baixar PDF</button>
                      </>) : <button type="button" className="btn-sm btn-gold" onClick={() => setAba('Seguros')}>Anexar PDF</button>}
                      <button type="button" className="btn-sm" onClick={() => setAba('Seguros')}>Abrir Seguros</button>
                    </div>
                  </article>
                )
              })}
            </section>
          )}
          <h3 id="form-imovel">{editandoImovelId ? 'Editar imóvel' : 'Cadastrar imóvel'}</h3>
          <form onSubmit={salvarImovel} className="form-grid form-premium">
            <label>Tipo do imóvel
              <select value={imovel.tipo} onChange={(e) => setImovel({ ...imovel, tipo: e.target.value })}>
                {TIPOS_IMOVEL.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </label>
            <label>Título <input name="titulo" required placeholder="Ex.: Ap. 307 — Residencial Algodoeiro" value={imovel.titulo} onChange={(e) => setImovel({ ...imovel, titulo: e.target.value })} /></label>
            <label>Endereço <input required placeholder="Rua, número e complemento" value={imovel.endereco} onChange={(e) => setImovel({ ...imovel, endereco: e.target.value })} /></label>
            <label>Bairro <input placeholder="Bairro (opcional)" value={imovel.bairro} onChange={(e) => setImovel({ ...imovel, bairro: e.target.value })} /></label>
            <label>Cidade <input required value={imovel.cidade} onChange={(e) => setImovel({ ...imovel, cidade: e.target.value })} /></label>
            <label>Proprietário <input name="proprietario_nome" required placeholder="Nome do proprietário" value={imovel.proprietario_nome} onChange={(e) => setImovel({ ...imovel, proprietario_nome: e.target.value })} /></label>
            <label>Aluguel mensal (R$) <input type="number" min={0} step="0.01" value={imovel.aluguel || ''} onChange={(e) => setImovel({ ...imovel, aluguel: Number(e.target.value) || 0 })} /></label>
            <label>Condomínio mensal (R$ — 0 se não tiver) <input name="condominio" type="number" min={0} step="0.01" value={imovel.condominio || ''} onChange={(e) => setImovel({ ...imovel, condominio: Number(e.target.value) || 0 })} /></label>
            <label>Dia de vencimento do condomínio (1 a 28) <input type="number" min={1} max={28} step={1} value={imovel.condominio_dia_vencimento} onChange={(e) => setImovel({ ...imovel, condominio_dia_vencimento: Number(e.target.value) || 10 })} /></label>
            <label>IPTU por parcela (R$) <input type="number" min={0} step="0.01" value={imovel.iptu_mensal || ''} onChange={(e) => setImovel({ ...imovel, iptu_mensal: Number(e.target.value) || 0 })} /></label>
            <label>Meses do IPTU (números separados por vírgula) <input placeholder="Ex.: 2,3,4,5,6,7,8,9,10,11" value={imovel.iptu_meses} onChange={(e) => setImovel({ ...imovel, iptu_meses: e.target.value })} /></label>
            <p className="muted">Ap 307: condomínio dia 10; IPTU de fevereiro a novembro (2–11), sem janeiro e dezembro. O reembolso da inquilina continua junto do aluguel.</p>
            <label>CEP (opcional) <input placeholder="Ex.: 13211-772" value={imovel.cep} onChange={(e) => setImovel({ ...imovel, cep: e.target.value })} /></label>
            <label>Área privativa (m²) <input type="number" min={0} step="0.01" value={imovel.area_privativa || ''} onChange={(e) => setImovel({ ...imovel, area_privativa: Number(e.target.value) || 0 })} /></label>
            <label>Quartos (se tiver) <input type="number" min={0} step={1} value={imovel.quartos || ''} onChange={(e) => setImovel({ ...imovel, quartos: Number(e.target.value) || 0 })} /></label>
            <label>Vagas de garagem (se tiver) <input type="number" min={0} step={1} value={imovel.vagas_garagem || ''} onChange={(e) => setImovel({ ...imovel, vagas_garagem: Number(e.target.value) || 0 })} /></label>
            <label>Matrícula (opcional) <input placeholder="Nº da matrícula" value={imovel.matricula} onChange={(e) => setImovel({ ...imovel, matricula: e.target.value })} /></label>
            <label>Observação <input placeholder="Detalhes do imóvel (opcional)" value={imovel.observacao} onChange={(e) => setImovel({ ...imovel, observacao: e.target.value })} /></label>
            <div className="form-actions"><button type="submit">{editandoImovelId ? 'Salvar alterações' : 'Salvar imóvel'}</button>{editandoImovelId && <button type="button" onClick={cancelarEdicaoImovel}>Cancelar edição</button>}</div>
          </form>
        </section>
      )}

      {aba === 'Contatos' && <Suspense fallback={<p className="carregando">Carregando…</p>}><AgendaContatos /></Suspense>}

      {aba === 'Contratos' && (
        <section>
          <div className="page-head"><h2 className="page-title">Contratos</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoContrato()}>+ Novo contrato</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoProprietario()}>+ Novo proprietário</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoInquilino()}>+ Novo inquilino</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoImovel()}>+ Novo imóvel</button>
          </div></div>
          <p className="muted">O contrato liga o imóvel à inquilina e ao proprietário. O código do portal é criado sozinho no cadastro — é com ele que a inquilina entra no Portal.</p>
          <Tabela cartoesMobile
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
                <button className="btn-sm" onClick={() => editarContrato(c)}>Editar</button>
                <button className="btn-sm" onClick={() => prepararRenovacao(c)}>Renovar</button>
                {c.status === 'ativo' && <button className="btn-sm btn-danger" onClick={() => abrirEncerramento(c)}>Encerrar</button>}
                <button className="btn-sm btn-danger" onClick={() => void excluirContrato(c)}>Excluir</button>
              </>
            )}
          />
          {previewContrato && (
            <div className="painel painel-preview" ref={previewRef} tabIndex={-1}>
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
                          <p className="aviso">Pagamento somente pelo Pix direto ao proprietário.</p>
                        </div>
                      ))}
                    </div>
                  ))}
                  <h3>Chamados que ela vê</h3>
                  {previewDados.chamados.length === 0 ? <p className="muted">Nenhum chamado aberto.</p> : previewDados.chamados.map((ch) => (
                    <p key={ch.id}>{String(ch.protocolo)} — {String(ch.titulo)} — <StatusBadge valor={statusAcompanhamentoDe(ch as unknown as Row)} rotulo={rotuloStatusChamado(ch as unknown as Row)} /></p>
                  ))}
                </>
              )}
              <div className="acao-linha">
                <button onClick={() => { setPreviewContrato(null); setPreviewDados(null); setPreviewQr({}) }}>Fechar pré-visualização</button>
              </div>
            </div>
          )}
          {previewLocadorContrato && (
            <div className="painel painel-preview" ref={previewLocadorRef} tabIndex={-1}>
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
                    <p key={Number(ch.id)}>{String(ch.protocolo)} — {String(ch.titulo)} — <StatusBadge valor={statusAcompanhamentoDe(ch as unknown as Row)} rotulo={rotuloStatusChamado(ch as unknown as Row)} /></p>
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
          <h3 id="form-contrato">{editandoContratoId ? 'Editar contrato' : 'Cadastrar contrato'}</h3>
          {imoveis.length === 0 ? (
            <p className="muted">Nenhum imóvel cadastrado ainda. <button type="button" className="btn-add" onClick={() => abrirNovoImovel()}>+ Novo imóvel</button></p>
          ) : (
          <form onSubmit={salvarContrato} className="form-grid form-premium">
            <label>Imóvel
              <select name="imovel_id" required value={novoContrato.imovel_id} onChange={(e) => setNovoContrato({ ...novoContrato, imovel_id: e.target.value })}>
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
            <label>Inquilina (nome completo) <input name="inquilino_nome" required placeholder="Nome da inquilina" value={novoContrato.inquilino_nome} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_nome: e.target.value })} /></label>
            <label>E-mail da inquilina <input type="email" placeholder="Para os lembretes de vencimento" value={novoContrato.inquilino_email} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_email: e.target.value })} /></label>
            <label>Contato da inquilina <input placeholder="Telefone / WhatsApp" value={novoContrato.inquilino_contato} onChange={(e) => setNovoContrato({ ...novoContrato, inquilino_contato: e.target.value })} /></label>
            <label>Proprietário (nome completo) <input name="locador_nome" required placeholder="Nome do proprietário" value={novoContrato.locador_nome} onChange={(e) => setNovoContrato({ ...novoContrato, locador_nome: e.target.value })} /></label>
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
            <label>Competência do condomínio
              <select value={novoContrato.condominio_metodo} onChange={(e) => setNovoContrato({ ...novoContrato, condominio_metodo: e.target.value as MetodoCondominio })}>
                {Object.entries(ROTULO_METODO_CONDOMINIO).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
              </select>
            </label>
            <label>Defasagem da competência (meses)
              <input type="number" min={0} max={3} step={1} value={novoContrato.condominio_defasagem_meses} onChange={(e) => setNovoContrato({ ...novoContrato, condominio_defasagem_meses: Math.min(3, Math.max(0, Number(e.target.value) || 0)) })} />
              <small className="muted">1 = boleto que vence em janeiro é competência de dezembro.</small>
            </label>
            <label className="check"><input type="checkbox" checked={novoContrato.lembretes_ativos} onChange={(e) => setNovoContrato({ ...novoContrato, lembretes_ativos: e.target.checked })} /> Enviar lembretes de vencimento por e-mail para a inquilina (quando o envio automático estiver ligado)</label>
            <label>Observação <textarea rows={2} placeholder="Detalhes do contrato (opcional)" value={novoContrato.observacao} onChange={(e) => setNovoContrato({ ...novoContrato, observacao: e.target.value })} /></label>
            <div className="form-actions">
              <button type="submit">{editandoContratoId ? 'Salvar alterações' : 'Salvar contrato'}</button>
              <button type="button" onClick={limparContrato}>{editandoContratoId ? 'Cancelar edição' : 'Limpar'}</button>
            </div>
            <p className="muted">Editar não ativa lembretes nem envia nada. O código do portal (6 letras e números) é criado sozinho quando necessário. A taxa é de 10% só a partir do 2º aluguel recebido. Se fechar a tela antes de salvar, o que você digitou fica guardado neste aparelho como rascunho.</p>
          </form>
          )}
          <h3>Reajustar aluguel pelo IPCA (anual)</h3>
          <p className="muted">Digite o IPCA acumulado do período (veja o índice oficial). O valor novo passa a valer nas próximas cobranças.</p>
          <form onSubmit={aplicarReajuste} className="form-narrow form-premium">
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
          <div className="page-head"><h2 className="page-title">Pasta completa do imóvel</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoDocumento()}>+ Novo documento</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoLaudo('entrada')}>+ Novo laudo</button>
          </div></div>
          <p className="muted">Todos os documentos do imóvel num lugar só — contratos, vistoria, seguro, boletos, comprovantes e manuais. Clique em Visualizar para abrir ou Baixar para guardar no aparelho. Só você e a Alice (administração) veem: proprietário, inquilina e Portal não veem documento nenhum.</p>
          {!anexosProntos && (
            <p className="erro-box">A pasta de anexos ainda não foi criada no banco — rode a migration 0005 no Supabase (SQL Editor). Enquanto isso, a leitura do PDF abaixo continua funcionando, mas o arquivo não será guardado.</p>
          )}

          <h3 id="form-pasta-documento">{docEditando ? 'Editar documento da pasta' : 'Adicionar documento à pasta'}</h3>
          <form onSubmit={(e) => void salvarDocumentoPasta(e)} className="form-grid form-premium">
            <label>Título do documento
              <input placeholder="Ex.: Comprovante do seguro — pago em 16/12/2026" value={docForm.titulo} onChange={(e) => setDocForm({ ...docForm, titulo: e.target.value })} />
            </label>
            <label>Tipo / categoria
              <select value={docForm.tipo} onChange={(e) => setDocForm({ ...docForm, tipo: e.target.value as TipoAnexo })}>
                {(Object.keys(ROTULO_TIPO_ANEXO) as TipoAnexo[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_ANEXO[t]}</option>)}
              </select>
            </label>
            <label>Imóvel / contrato
              <select value={docForm.contrato_id} onChange={(e) => setDocForm({ ...docForm, contrato_id: e.target.value })}>
                <option value="">Sem vínculo (pasta da inquilina abaixo)</option>
                {[...contratos].sort((a, b) => (ehLocacao(a) ? 0 : 1) - (ehLocacao(b) ? 0 : 1)).map((c) => {
                  const im = imoveis.find((i) => Number(i.id) === Number(c.imovel_id))
                  return <option key={c.id as number} value={String(c.id)}>{im ? String(im.titulo) : `Contrato ${String(c.id)}`} — {rotuloTipoContrato(tipoContrato(c))} — {String(c.inquilino_nome)}</option>
                })}
              </select>
            </label>
            {!docEditando && (
              <label>Arquivo (PDF, JPG ou PNG)
                <input type="file" accept="application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png" onChange={(e) => setDocArquivo(e.target.files?.[0] ?? null)} />
              </label>
            )}
            <label>Observação
              <input placeholder="Ex.: pago em 16/12/2026 via Mercado Pago" value={docForm.observacao} onChange={(e) => setDocForm({ ...docForm, observacao: e.target.value })} />
            </label>
            <div className="acao-linha">
              <button type="submit" className="btn-gold" disabled={docSalvando}>{docSalvando ? 'Salvando…' : docEditando ? 'Salvar alterações' : 'Guardar na pasta'}</button>
              {docEditando && <button type="button" onClick={() => { setDocEditando(null); setDocForm({ titulo: '', tipo: 'outro', contrato_id: '', observacao: '' }) }}>Cancelar edição</button>}
            </div>
          </form>

          <h3>Documentos guardados</h3>
          {anexos.length === 0 ? (
            <p className="muted">Nenhum documento guardado ainda. Adicione o primeiro acima.</p>
          ) : (
            [...new Set(anexos.map((a) => {
              const ct = contratos.find((c) => Number(c.id) === Number(a.contrato_id))
              const im = ct ? imoveis.find((i) => Number(i.id) === Number(ct.imovel_id)) : null
              return im ? String(im.titulo) : a.inquilino_nome
            }))].map((grupo) => (
              <div key={grupo} className="pasta-imovel">
                <h3>{grupo}</h3>
                {CATEGORIAS_PASTA.map((categoria) => {
                  const docs = anexos.filter((a) => {
                    const ct = contratos.find((c) => Number(c.id) === Number(a.contrato_id))
                    const im = ct ? imoveis.find((i) => Number(i.id) === Number(ct.imovel_id)) : null
                    return (im ? String(im.titulo) : a.inquilino_nome) === grupo && categoriaDoAnexo(a.tipo_documento) === categoria
                  })
                  if (!docs.length) return null
                  return (
                    <div key={categoria} className="pasta-categoria">
                      <h4>{categoria} <span className="muted">({docs.length})</span></h4>
                      <div className="pasta-grid">
                        {docs.map((a) => (
                          <article key={a.id} className="doc-card">
                            <strong>{a.titulo || ROTULO_TIPO_ANEXO[a.tipo_documento]}</strong>
                            <span className="muted">{ROTULO_TIPO_ANEXO[a.tipo_documento]} • {a.nome_arquivo}</span>
                            <span className="muted">{formatarCelula('tamanho_bytes', a.tamanho_bytes)} • guardado em {formatarDataHora(a.created_at)}</span>
                            {a.observacao && <span className="muted">{a.observacao}</span>}
                            <div className="acao-linha">
                              <button className="btn-sm btn-gold" onClick={() => void visualizarAnexoClick(a)}>Visualizar</button>
                              <button className="btn-sm" onClick={() => void baixarAnexoClick(a)}>Baixar</button>
                              <button className="btn-sm" onClick={() => editarDocumentoPasta(a)}>Editar</button>
                              {a.nome_arquivo.toLowerCase().endsWith('.pdf') && <button className="btn-sm" onClick={() => void lerAnexoSalvo(a)}>Ler e preencher</button>}
                              <button className="btn-sm btn-danger" onClick={() => void excluirAnexoClick(a)}>Excluir</button>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ))
          )}

          <h3 id="form-anexo">Cadastrar negócio em lote</h3>
          <p className="muted">Selecione de uma vez locação, administração, intermediação e termo — ou marque os anexos já guardados abaixo. O sistema mescla, mostra divergências e só salva quando você confirmar. Lembretes nascem desligados; nenhum convite, cobrança ou notificação é enviado.</p>
          <form onSubmit={(e) => void enviarELerAnexo(e)} className="form-grid form-premium">
            <label>Tipo do documento
              <select value={anexoTipo} onChange={(e) => setAnexoTipo(e.target.value as TipoAnexo)}>
                <option value="locacao">Locação</option>
                <option value="administracao">Administração</option>
                <option value="intermediacao">Intermediação</option>
                <option value="termo">Termo</option>
                <option value="laudo_entrada">Laudo de vistoria — entrada</option>
                <option value="laudo_saida">Laudo de vistoria — saída</option>
                <option value="contestacao">Apontamentos pós-entrega/manutenção</option>
                <option value="comprovante_caucao">Comprovante de caução</option>
                <option value="outro">Outro</option>
              </select>
            </label>
            {anexoTipo === 'termo' && <p className="muted">Termos (ex.: complementação de caução/entrega de chaves, ciência da moradora) ficam na pasta da inquilina. Vincule de preferência ao contrato de locação.</p>}
            {(anexoTipo === 'laudo_entrada' || anexoTipo === 'laudo_saida') && <p className="muted">Laudo de entrada e de saída são campinhos separados na aba Laudos de vistoria. Vincule ao contrato de locação e depois selecione o PDF no campinho certo.</p>}
            <label>Inquilina (nome completo — pasta dos anexos; pode completar após a leitura)
              <input placeholder="Ex.: Suelyn Damaceno da Silva" value={anexoInquilino} onChange={(e) => setAnexoInquilino(e.target.value)} list="lista-inquilinas" />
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
            <label>PDFs novos (pode selecionar vários)
              <input type="file" multiple accept="application/pdf,.pdf" onChange={(e) => { const arquivos = [...(e.target.files ?? [])]; setAnexoArquivos(arquivos); setAnexoArquivo(arquivos[0] ?? null) }} />
            </label>
            {anexoArquivos.length > 0 && <p className="muted">{anexoArquivos.length} PDF(s) selecionado(s): {anexoArquivos.map((a) => a.name).join(', ')}</p>}
            {anexos.length > 0 && (
              <div>
                <p className="muted"><strong>Anexos já guardados:</strong> marque os que entram neste lote.</p>
                {anexos.map((a) => (
                  <label key={a.id} className="check">
                    <input
                      type="checkbox"
                      checked={loteAnexosIds.includes(a.id)}
                      onChange={(e) => setLoteAnexosIds(e.target.checked ? [...loteAnexosIds, a.id] : loteAnexosIds.filter((id) => id !== a.id))}
                    />
                    {ROTULO_TIPO_ANEXO[a.tipo_documento]} — {a.nome_arquivo} — {a.inquilino_nome}
                  </label>
                ))}
              </div>
            )}
            <div className="acao-linha">
              <button type="submit" disabled={lendoPdf}>{lendoPdf ? 'Lendo documentos…' : 'Ler documentos e revisar'}</button>
              {(anexoArquivos.length > 0 || loteAnexosIds.length > 0) && (
                <button type="button" onClick={() => { setAnexoArquivos([]); setAnexoArquivo(null); setLoteAnexosIds([]) }}>Limpar seleção</button>
              )}
            </div>
          </form>
          {revisao && revisaoOrigem && (
            <div className="painel">
              <h3>Revisão do lote — {revisaoOrigens.length} documento(s)</h3>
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
              <p className="muted">A intermediação vira contrato documental vinculado; comissão/divisão fora do contrato deve ficar na observação abaixo para não se perder.</p>
              <div className="form-grid form-premium">
                <label>Proprietário(s) <input value={loteProprietarios} onChange={(e) => setLoteProprietarios(e.target.value)} placeholder="Ex.: Claudio Cantoni e Laís Letícia Martins Cantoni" /></label>
                <label>E-mail da inquilina (só cadastro; não envia nada) <input type="email" value={loteEmailInquilina} onChange={(e) => setLoteEmailInquilina(e.target.value)} /></label>
                <label>Contato da inquilina <input value={loteContatoInquilina} onChange={(e) => setLoteContatoInquilina(e.target.value)} placeholder="Telefone / WhatsApp" /></label>
                <label>Meses do IPTU <input value={loteIptuMeses} onChange={(e) => setLoteIptuMeses(e.target.value)} placeholder="2,3,4,5,6,7,8,9,10,11" /></label>
                <label>Dia de vencimento do condomínio <input type="number" min={1} max={28} value={loteCondominioDia} onChange={(e) => setLoteCondominioDia(Number(e.target.value) || 10)} /></label>
                <label className="check"><input type="checkbox" checked={loteChavesEntregues} onChange={(e) => setLoteChavesEntregues(e.target.checked)} /> Chaves já entregues — ativar locação</label>
                <p className="muted">Ativar não gera cobrança nem envio. Para o Ap 307: chaves entregues, IPTU fev–nov, condomínio dia 10, aluguel dia 12, taxa de 10% a partir do 2º aluguel e lembretes desligados.</p>
                <label>Observação do negócio <textarea rows={3} value={loteObservacao} onChange={(e) => setLoteObservacao(e.target.value)} placeholder="Ex.: divisão da intermediação, caução, apólice, pendências de assinatura…" /></label>
              </div>
              <div className="acao-linha">
                {revisao.leituras.some((l) => l.tipo === 'locacao' || l.tipo === 'administracao' || l.tipo === 'intermediacao') ? (
                  <button className="btn-gold" onClick={() => void cadastrarAutomaticamente()}>Cadastrar negócio completo</button>
                ) : (
                  <span className="muted">Nenhum contrato detectado — salve só os anexos ou aplique aos formulários.</span>
                )}
                <button onClick={() => void salvarAnexoRevisao(true)}>Salvar anexos e aplicar aos formulários</button>
                <button onClick={() => void salvarAnexoRevisao(false)}>Salvar só os anexos</button>
                <button onClick={() => { setRevisao(null); setRevisaoOrigem(null); setRevisaoOrigens([]) }}>Descartar</button>
              </div>
              <p className="muted">O lote cria ou reutiliza um único imóvel, cria os contratos detectados sem duplicar os já existentes e vincula cada PDF ao contrato certo. Termo/outro fica como anexo da locação. Nada é enviado para a inquilina.</p>
            </div>
          )}
        </section>
      )}


      {aba === 'Laudos de vistoria' && (
        <section>
          <div className="page-head"><h2 className="page-title">Laudos de vistoria</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoLaudo('entrada')}>+ Novo laudo de entrada</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovoLaudo('saida')}>+ Novo laudo de saída</button>
          </div></div>
          <p className="muted">Entrada e saída em campinhos separados, por contrato de locação. Tudo editável: data, assinatura, prazo e apontamentos pós-entrega da entrada, itens apontados e o PDF de cada laudo. A saída fica vazia/futura até a entrega do imóvel. Salvar aqui não envia nada para a inquilina.</p>
          {!laudosProntos && (
            <p className="erro-box">A tabela de laudos ainda não foi criada no banco — rode a migration 0015 no Supabase (SQL Editor). Os campinhos abaixo já mostram o formato; o salvamento libera após a migration.</p>
          )}
          {contratos.filter((c) => ehLocacao(c)).length === 0 ? (
            <p className="muted">Nenhum contrato de locação cadastrado ainda.</p>
          ) : contratos.filter((c) => ehLocacao(c)).map((contrato) => {
            const imovel = imoveis.find((i) => Number(i.id) === Number(contrato.imovel_id))
            return (
              <div key={contrato.id as number}>
                <h3>{imovel ? String(imovel.titulo) : `Contrato ${String(contrato.id)}`} — {String(contrato.inquilino_nome)}</h3>
                <p className="muted">Proprietário: {String(contrato.locador_nome)} • Locação {formatarData(contrato.inicio)} a {formatarData(contrato.fim)} • <StatusBadge valor={String(contrato.status)} rotulo={ROTULO_STATUS[String(contrato.status)] ?? String(contrato.status)} /></p>
                <div className="laudos-grid">
                  {(['entrada', 'saida'] as const).map((tipo) => {
                    const contratoId = Number(contrato.id)
                    const chave = chaveLaudo(contratoId, tipo)
                    const form = formDoLaudo(contratoId, tipo)
                    const anexoAtual = anexos.find((a) => String(a.id) === form.anexo_id)
                    const tipoAnexo = tipo === 'entrada' ? 'laudo_entrada' : 'laudo_saida'
                    return (
                      <div key={tipo} id={`laudo-${tipo}`} className="painel laudo-card">
                        <h3>{tipo === 'entrada' ? 'Laudo de entrada' : 'Laudo de saída'}</h3>
                        <p className="muted">{tipo === 'entrada'
                          ? 'Vistoria de entrada assinada, prazo dos apontamentos pós-entrega e itens apontados.'
                          : 'Campo futuro: preencher e anexar o PDF na saída, comparando com a entrada.'}</p>
                        <div className="form-grid laudo-form">
                          <label>Número do laudo <input placeholder={tipo === 'entrada' ? 'Ex.: 18' : 'Na saída'} value={form.numero} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'numero', e.target.value)} /></label>
                          <label>Status / assinatura
                            <select value={form.status} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'status', e.target.value)}>
                              <option value="pendente">Pendente</option>
                              <option value="aguardando_assinatura">Aguardando assinatura</option>
                              <option value="assinado">Assinado</option>
                              <option value="contestado">Assinado, com apontamentos</option>
                              <option value="concluido">Concluído</option>
                            </select>
                          </label>
                          <label>Data da vistoria <input type="date" value={form.data_vistoria} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'data_vistoria', e.target.value)} /></label>
                          <label>Data da assinatura <input type="date" value={form.data_assinatura} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'data_assinatura', e.target.value)} /></label>
                          {tipo === 'entrada' && (
                            <>
                              <label>Prazo dos apontamentos pós-entrega <input type="date" value={form.prazo_contestacao} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'prazo_contestacao', e.target.value)} /></label>
                              <label>Apontamentos recebidos em <input type="date" value={form.contestacao_recebida_em} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'contestacao_recebida_em', e.target.value)} /></label>
                              <label>Status dos apontamentos
                                <select value={form.contestacao_status} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'contestacao_status', e.target.value)}>
                                  <option value="nao_recebida">Não recebida</option>
                                  <option value="recebida">Recebida</option>
                                  <option value="em_analise">Em análise</option>
                                  <option value="respondida">Respondida</option>
                                  <option value="encerrada">Encerrada</option>
                                </select>
                              </label>
                              <label>Itens apontados <textarea rows={5} value={form.itens_contestados} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'itens_contestados', e.target.value)} placeholder="Um item por linha, com a classificação…" /></label>
                              <p className="muted">Classifique cada item: divergiu do laudo dentro do prazo = apontamento + manutenção; já constava no laudo = só registro/verificação de origem; registro/esclarecimento não é defeito; retirada a combinar não é defeito.</p>
                            </>
                          )}
                          <label>PDF já guardado nos Anexos
                            <select value={form.anexo_id} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'anexo_id', e.target.value)}>
                              <option value="">Nenhum PDF vinculado ainda</option>
                              {anexos.filter((a) => a.tipo_documento === tipoAnexo || String(a.id) === form.anexo_id).map((a) => (
                                <option key={a.id} value={String(a.id)}>{a.nome_arquivo} — {a.inquilino_nome}</option>
                              ))}
                            </select>
                          </label>
                          <label>Ou anexar PDF agora <input type="file" accept="application/pdf,.pdf" onChange={(e) => setArquivoLaudo((atual) => ({ ...atual, [chave]: e.target.files?.[0] ?? null }))} /></label>
                          {arquivoLaudo[chave] && <p className="muted">PDF selecionado: {arquivoLaudo[chave]?.name} — sobe ao salvar.</p>}
                          <label>Observação <textarea rows={3} value={form.observacao} onChange={(e) => mudarFormLaudo(contratoId, tipo, 'observacao', e.target.value)} placeholder="Assinaturas, chaves, pendências…" /></label>
                        </div>
                        <div className="acao-linha">
                          <button className="btn-gold" disabled={salvandoLaudo === chave} onClick={() => void salvarLaudo(contrato, tipo)}>
                            {salvandoLaudo === chave ? 'Salvando…' : `Salvar laudo de ${tipo}`}
                          </button>
                          {anexoAtual && <button onClick={() => void baixarAnexoClick(anexoAtual)}>Baixar PDF</button>}
                        </div>
                        <p className="muted">{anexoAtual ? `PDF vinculado: ${anexoAtual.nome_arquivo}` : 'Sem PDF vinculado neste campinho ainda.'}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </section>
      )}

      {aba === 'Financeiro' && (
        <section>
          <div className="page-head"><h2 className="page-title">Financeiro</h2><div className="add-actions">
            <button className="btn-add" onClick={() => { setAba('Financeiro'); irParaFormulario('form-cobranca-avulsa') }}>+ Nova cobrança</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovaContaCondominio()}>+ Novo condomínio</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovaConta()}>+ Nova conta</button>
          </div></div>
          <p className="muted">Aqui nascem as cobranças do mês, a baixa quando o aluguel entra e o demonstrativo do locador. O aluguel é pago direto ao locador — a administração só controla.</p>
          <Tabela cartoesMobile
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
          <form onSubmit={lancarEncargos} className="form-narrow form-premium">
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
          <h3 id="form-cobranca-avulsa">Lançar cobrança avulsa</h3>
          <p className="muted">Para condomínio, IPTU avulso, consumo ou qualquer outro valor do contrato.</p>
          <form onSubmit={lancarAvulsa} className="form-narrow form-premium">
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
            <label>Valor (R$) <input name="valor" required type="number" min={0} step="0.01" value={avulsa.valor || ''} onChange={(e) => setAvulsa({ ...avulsa, valor: Number(e.target.value) || 0 })} /></label>
            <label>Vencimento <input required type="date" value={avulsa.vencimento} onChange={(e) => setAvulsa({ ...avulsa, vencimento: e.target.value })} /></label>
            <button type="submit">Lançar cobrança</button>
          </form>
          <h3>Demonstrativo ao locador</h3>
          <p className="muted">O aluguel é pago direto ao locador — a administração não recebe nem repassa o dinheiro. O demonstrativo mostra o que ele recebeu no mês e quanto da taxa é devido à administração (10% só a partir do 2º aluguel recebido).</p>
          <form onSubmit={gerarDemonstrativo} className="form-narrow form-premium">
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
          <Tabela cartoesMobile
            linhas={repasses.map((r) => ({ ...r, contrato_id: `Contrato ${String(r.contrato_id)} — ${String(contratos.find((c) => Number(c.id) === Number(r.contrato_id))?.inquilino_nome ?? '')}` }))}
            colunas={['contrato_id', 'competencia', 'bruto', 'taxa_pct', 'taxa_valor', 'liquido', 'pago_em']}
            vazio="Nenhum demonstrativo gerado ainda."
            acoes={(r) => !r.pago_em ? (
              <button className="btn-sm" onClick={() => void marcarTaxaRecebida(r)}>Taxa recebida</button>
            ) : null}
          />
        </section>
      )}

      {aba === 'Documentos & Relatórios' && <Suspense fallback={<p className="carregando">Carregando documentos…</p>}><DocumentosFinanceiros /></Suspense>}

      {aba === 'Pix direto' && (
        <section>
          <div className="page-head"><h2 className="page-title">Pix direto</h2><div className="add-actions">
            <button className="btn-add" onClick={() => irParaFormulario('form-pix')}>+ Novo Pix</button>
            <button className="btn-add btn-add-sec" onClick={() => irParaFormulario('form-conta-recebimento')}>+ Nova conta de recebimento</button>
          </div></div>
          <p className="muted">O Pix vai direto para a conta da chave cadastrada, em nome do proprietário. Não há boleto bancário neste sistema.</p>
          <Tabela linhas={boletos} colunas={['id', 'beneficiario', 'valor', 'vencimento', 'tipo_chave_pix', 'status']} vazio="Nenhum Pix gerado ainda." />
          <h3 id="form-pix">Gerar Pix (cola e QR Code)</h3>
          <form onSubmit={gerarPix} className="form-narrow form-premium">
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
          <h3 id="form-conta-recebimento">Contas de recebimento</h3>
          <p className="muted">Contas dos proprietários para receber o Pix. Cadastre uma vez e use sempre que gerar o Pix.</p>
          <Tabela linhas={contasRecebimento} colunas={['proprietario_nome', 'rotulo', 'banco', 'agencia', 'conta', 'tipo_conta', 'titular_nome', 'padrao']} vazio="Nenhuma conta cadastrada. Cadastre a conta do proprietário abaixo." />
          <form onSubmit={salvarConta} className="form-narrow form-premium">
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
          <div className="page-head"><h2 className="page-title">Chamados</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoChamado()}>+ Novo chamado</button>
          </div></div>
          <p className="muted">Receba, classifique, direcione e acompanhe. Nada aqui envia mensagem nem gera acesso.</p>
          {!acompanhamentoPronto && <p className="aviso">Para guardar protocolo externo, agendamento e linha do tempo completa, rode a migration 0019 no Supabase.</p>}
          {chamados.length === 0 ? <p className="muted">Nenhum chamado registrado.</p> : (
            <div className="chamados-grupos">
              {gruposChamados.map((grupo) => (
                <section key={grupo.id} className="chamados-grupo" aria-label={grupo.titulo}>
                  <h3>{grupo.titulo} <span>{grupo.itens.length}</span></h3>
                  <div className="chamados-lista">
              {grupo.itens.map((c) => {
                const id = Number(c.id); const aberto = chamadoAbertoId === id; const statusAcomp = statusAcompanhamentoDe(c)
                const timeline = chamadoMensagens.filter((m) => Number(m.chamado_id) === id)
                return (
                  <article key={id} className="chamado-card">
                    <button type="button" className="chamado-resumo" aria-expanded={aberto} onClick={() => setChamadoAbertoId(aberto ? null : id)}>
                      <span className="chamado-resumo-texto">
                        <strong>{String(c.titulo)}</strong>
                        <small>{String(c.protocolo)} • {ROTULO_TIPO_GERAL[String(c.tipo)] ?? String(c.tipo)} • prioridade {String(c.prioridade)}</small>
                        <small>{c.proximo_passo ? `Próximo: ${String(c.proximo_passo)}${c.data_proximo_passo ? ` • ${formatarData(c.data_proximo_passo)}` : ''}` : c.data_agendamento ? `Agendado: ${formatarDataHora(c.data_agendamento)}` : 'Toque para ver e acompanhar'}</small>
                      </span>
                      <span className="chamado-resumo-status"><StatusBadge valor={statusAcomp} rotulo={ROTULO_STATUS[statusAcomp] ?? statusAcomp} /><span aria-hidden="true">{aberto ? '▴' : '▾'}</span></span>
                    </button>
                    {aberto && (
                      <div className="chamado-detalhe">
                        <div className="chamado-grade">
                          <p><span>Responsável (lei)</span><strong>{c.responsavel_lei === 'locador' ? 'Locador' : c.responsavel_lei === 'locatario' ? 'Inquilino(a)' : 'A classificar'}</strong></p>
                          <p><span>Direcionado para</span><strong>{c.destino_acompanhamento ? rotuloDestinoChamado(c.destino_acompanhamento) : (c.responsavel_encaminhamento ? formatarCelula('responsavel_encaminhamento', c.responsavel_encaminhamento) : 'Ainda não')}</strong></p>
                          <p><span>Data do direcionamento</span><strong>{formatarData(c.data_direcionamento)}</strong></p>
                          <p><span>Protocolo externo</span><strong>{String(c.protocolo_externo ?? '—')}</strong></p>
                          <p><span>Abertura externa</span><strong>{formatarData(c.data_abertura_externa)}</strong></p>
                          <p><span>Janela de atendimento</span><strong>{formatarDataHora(c.data_agendamento)}{c.data_agendamento_fim ? ` até ${formatarDataHora(c.data_agendamento_fim)}` : ''}</strong></p>
                          <p><span>Prestador</span><strong>{[c.prestador_nome, c.prestador_identificacao].filter(Boolean).join(' • ') || '—'}</strong></p>
                          <p><span>Contato responsável</span><strong>{String(c.contato_responsavel ?? '—')}</strong></p>
                          <p><span>Registrado em</span><strong>{formatarData(c.data_registro ?? c.created_at)}</strong></p>
                        </div>
                        {c.descricao ? <p className="chamado-descricao">{String(c.descricao)}</p> : null}
                        {c.observacao_acompanhamento ? <p className="chamado-descricao"><strong>Observação:</strong> {String(c.observacao_acompanhamento)}</p> : null}
                        <div className="acao-linha chamado-acoes">
                          <button type="button" className="btn-sm" onClick={() => abrirAcompanhamento(c)}>Editar / anotar / classificar</button>
                          <button type="button" className="btn-sm" onClick={() => abrirResponder(c)}>Responder</button>
                          {statusAcomp !== 'concluido' && statusAcomp !== 'cancelado' && <button type="button" className="btn-sm btn-danger" onClick={() => void fecharChamado(c)}>Concluir</button>}
                        </div>

                        {acompanhando && Number(acompanhando.id) === id && (
                          <div ref={acompRef} className="painel chamado-form-painel">
                            <h3>Editar chamado — anotação, classificação e status</h3>
                            <p className="muted">Você escreve, classifica e muda o status aqui. Salvar registra na linha do tempo e não envia nada para ninguém.</p>
                            <form onSubmit={salvarAcompanhamento} className="form-premium chamado-form">
                              <label>Status do chamado
                                <select value={acompForm.status_acompanhamento} onChange={(e) => setAcompForm({ ...acompForm, status_acompanhamento: e.target.value })}>
                                  {STATUS_ACOMPANHAMENTO.map((st) => <option key={st.valor} value={st.valor}>{st.rotulo}</option>)}
                                </select>
                              </label>
                              <label>Responsabilidade (locador / inquilino)
                                <select value={acompForm.responsavel_lei} onChange={(e) => setAcompForm({ ...acompForm, responsavel_lei: e.target.value })}>
                                  <option value="">A classificar</option>
                                  <option value="locador">Do locador</option>
                                  <option value="locatario">Do inquilino(a)</option>
                                </select>
                              </label>
                              <label>Direcionar para (quem acompanha/executa)
                                <select value={acompForm.destino_acompanhamento} onChange={(e) => setAcompForm({ ...acompForm, destino_acompanhamento: e.target.value })}>
                                  {DESTINOS_ACOMPANHAMENTO.map((d) => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
                                </select>
                              </label>
                              <label>Próximo passo <input value={acompForm.proximo_passo} onChange={(e) => setAcompForm({ ...acompForm, proximo_passo: e.target.value })} placeholder="Ex.: aguardar a inquilina escolher o período" /></label>
                              <label className="chamado-campo-longo">Anotação livre (entra na linha do tempo) <textarea rows={3} value={atualizacaoTexto} onChange={(e) => setAtualizacaoTexto(e.target.value)} placeholder="Escreva o que aconteceu ou o que ficou combinado…" /></label>
                              <label className="chamado-campo-longo">Observação fixa do chamado <textarea rows={3} value={acompForm.observacao_acompanhamento} onChange={(e) => setAcompForm({ ...acompForm, observacao_acompanhamento: e.target.value })} placeholder="Fica visível no cartão do chamado" /></label>
                              <label>Data do direcionamento <input type="date" value={acompForm.data_direcionamento} onChange={(e) => setAcompForm({ ...acompForm, data_direcionamento: e.target.value })} /></label>
                              <label>Data do próximo passo <input type="date" value={acompForm.data_proximo_passo} onChange={(e) => setAcompForm({ ...acompForm, data_proximo_passo: e.target.value })} /></label>
                              <label>Número do protocolo externo <input value={acompForm.protocolo_externo} onChange={(e) => setAcompForm({ ...acompForm, protocolo_externo: e.target.value })} placeholder="Ex.: protocolo da Porto" /></label>
                              <label>Data de abertura do chamado externo <input type="date" value={acompForm.data_abertura_externa} onChange={(e) => setAcompForm({ ...acompForm, data_abertura_externa: e.target.value })} /></label>
                              <label>Início da janela <input type="datetime-local" value={acompForm.data_agendamento} onChange={(e) => setAcompForm({ ...acompForm, data_agendamento: e.target.value })} /></label>
                              <label>Fim da janela <input type="datetime-local" value={acompForm.data_agendamento_fim} onChange={(e) => setAcompForm({ ...acompForm, data_agendamento_fim: e.target.value })} /></label>
                              <label>Nome do prestador <input value={acompForm.prestador_nome} onChange={(e) => setAcompForm({ ...acompForm, prestador_nome: e.target.value })} placeholder="Ex.: técnico da Porto" /></label>
                              <label>Identificação do prestador <input value={acompForm.prestador_identificacao} onChange={(e) => setAcompForm({ ...acompForm, prestador_identificacao: e.target.value })} placeholder="Ex.: 4100" /></label>
                              <label>Responsável / contato <input value={acompForm.contato_responsavel} onChange={(e) => setAcompForm({ ...acompForm, contato_responsavel: e.target.value })} placeholder="Nome, empresa ou telefone" /></label>
                              <label>Data/hora da anotação (opcional) <input type="datetime-local" value={atualizacaoData} onChange={(e) => setAtualizacaoData(e.target.value)} /></label>
                              <div className="acao-linha">
                                <button type="submit">Salvar no chamado</button>
                                <button type="button" onClick={() => setAcompanhando(null)}>Cancelar</button>
                              </div>
                            </form>
                          </div>
                        )}

                        {respondendo && Number(respondendo.id) === id && (
                          <div className="painel chamado-form-painel">
                            <h3>Responder chamado</h3>
                            <form onSubmit={enviarResposta} className="form-premium chamado-form">
                              <label>Resposta / atualização
                                <textarea ref={respostaRef} rows={4} required value={respostaTexto} onChange={(e) => setRespostaTexto(e.target.value)} placeholder="Escreva o andamento. Fica só no sistema, nada é enviado." />
                              </label>
                              <label>Status de acompanhamento
                                <select value={respostaStatus} onChange={(e) => setRespostaStatus(e.target.value)}>
                                  {STATUS_ACOMPANHAMENTO.map((st) => <option key={st.valor} value={st.valor}>{st.rotulo}</option>)}
                                </select>
                              </label>
                              <label>Responsabilidade (Lei do Inquilinato, arts. 22/23)
                                <select value={respostaResponsavel} onChange={(e) => setRespostaResponsavel(e.target.value)}>
                                  <option value="">Manter como está</option><option value="locador">Do locador</option><option value="locatario">Do inquilino</option>
                                </select>
                              </label>
                              <div className="acao-linha">
                                <button type="submit">Registrar resposta</button>
                                <button type="button" onClick={() => setRespondendo(null)}>Cancelar</button>
                              </div>
                            </form>
                          </div>
                        )}

                        <div className="chamado-timeline">
                          <h4>Linha do tempo</h4>
                          {timeline.length === 0 ? <p className="muted">Nenhuma atualização registrada ainda.</p> : (
                            <ol>{[...timeline].sort((a, b) => String(b.data_evento ?? b.created_at).localeCompare(String(a.data_evento ?? a.created_at))).map((m) => (
                              <li key={String(m.id)}>
                                <small>{formatarDataHora(m.data_evento ?? m.created_at)}{m.status_acompanhamento ? ` • ${ROTULO_STATUS[String(m.status_acompanhamento)] ?? String(m.status_acompanhamento)}` : ''} • {String(m.autor_nome ?? 'Administração')}</small>
                                <p>{String(m.mensagem)}</p>
                              </li>
                            ))}</ol>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      )}

      {aba === 'Notificações' && <Suspense fallback={<p className="carregando">Carregando…</p>}><Notificacoes /></Suspense>}

      {aba === 'Demandas' && (
        <section>
          <div className="page-head"><h2 className="page-title">Demandas</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovoChamado()}>+ Nova demanda</button>
          </div></div>
          <p className="muted">Toda demanda vira um chamado com protocolo. A administração recebe, classifica de quem é a responsabilidade (arts. 22/23 da Lei do Inquilinato) e direciona ao responsável — não orça, não contrata e não gerencia obra, nem para orçamentos.</p>
          <h3 id="form-demanda">Registrar demanda</h3>
          <form onSubmit={registrarDemanda} className="form-narrow form-premium">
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
            <label>Encaminhado para (quem decide/executa)
              <select value={novaDemanda.responsavel_encaminhamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, responsavel_encaminhamento: e.target.value })}>
                <option value="">Ainda vou direcionar</option>
                <option value="proprietario">Proprietário</option>
                <option value="proprietario_porto_assistencia">Proprietário / assistência Porto</option>
                <option value="condominio_sindico_via_proprietario">Condomínio/síndico via proprietário</option>
                <option value="proprietario_decisao_sem_urgencia">Decisão do proprietário (sem urgência)</option>
                <option value="somente_registro">Somente registro</option>
              </select>
            </label>
            <details className="chamado-novo-acomp">
              <summary>Direcionamento e acompanhamento (opcional)</summary>
              <label>Direcionar para
                <select value={novaDemanda.destino_acompanhamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, destino_acompanhamento: e.target.value })}>
                  {DESTINOS_ACOMPANHAMENTO.map((d) => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
                </select>
              </label>
              <label>Data do direcionamento <input type="date" value={novaDemanda.data_direcionamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, data_direcionamento: e.target.value })} /></label>
              <label>Protocolo externo <input value={novaDemanda.protocolo_externo} onChange={(e) => setNovaDemanda({ ...novaDemanda, protocolo_externo: e.target.value })} /></label>
              <label>Abertura externa <input type="date" value={novaDemanda.data_abertura_externa} onChange={(e) => setNovaDemanda({ ...novaDemanda, data_abertura_externa: e.target.value })} /></label>
              <label>Agendamento do serviço <input type="datetime-local" value={novaDemanda.data_agendamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, data_agendamento: e.target.value })} /></label>
              <label>Responsável / contato <input value={novaDemanda.contato_responsavel} onChange={(e) => setNovaDemanda({ ...novaDemanda, contato_responsavel: e.target.value })} /></label>
              <label>Status
                <select value={novaDemanda.status_acompanhamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, status_acompanhamento: e.target.value })}>
                  {STATUS_ACOMPANHAMENTO.map((st) => <option key={st.valor} value={st.valor}>{st.rotulo}</option>)}
                </select>
              </label>
              <label>Próximo passo <input value={novaDemanda.proximo_passo} onChange={(e) => setNovaDemanda({ ...novaDemanda, proximo_passo: e.target.value })} /></label>
              <label>Data do próximo passo <input type="date" value={novaDemanda.data_proximo_passo} onChange={(e) => setNovaDemanda({ ...novaDemanda, data_proximo_passo: e.target.value })} /></label>
              <label>Observação <textarea rows={3} value={novaDemanda.observacao_acompanhamento} onChange={(e) => setNovaDemanda({ ...novaDemanda, observacao_acompanhamento: e.target.value })} /></label>
            </details>
            <button type="submit">Registrar demanda</button>
          </form>
          <div className="demandas-resumo">
            <p><strong>{chamadosAbertos.length}</strong> demanda(s) aberta(s) • <strong>{chamadosConcluidos.length}</strong> concluída(s)/registro • <strong>{chamados.length}</strong> no total.</p>
            <p className="muted">A lista completa fica em um lugar só, agrupada por responsável, para não repetir nem divergir.</p>
            <button type="button" className="btn-gold" onClick={() => setAba('Chamados')}>Ver chamados por responsável</button>
          </div>
        </section>
      )}

      {aba === 'Consumo' && (
        <section>
          <div className="page-head"><h2 className="page-title">Consumo</h2><div className="add-actions">
            <button className="btn-add" onClick={() => abrirNovaConta()}>+ Nova conta</button>
            <button className="btn-add btn-add-sec" onClick={() => abrirNovaContaCondominio()}>+ Novo condomínio</button>
          </div></div>
          <p className="muted">Contas de luz, água e gás do imóvel, editáveis, com divisão entre inquilina e proprietário. Só lance cobrança quando for repassar; conta “não receber” fica só como registro.</p>
          <Tabela
            linhas={consumo}
            colunas={['id', 'tipo', 'competencia', 'concessionaria', 'valor_total', 'parte_inquilina', 'parte_proprietario', 'vencimento', 'status', 'observacao']}
            vazio="Nenhuma conta de consumo registrada."
            acoes={(c) => (
              <>
                <button className="btn-sm" onClick={() => editarContaConsumo(c)}>Editar</button>
                {c.status === 'pendente' && Number(c.valor_total) > 0 && !c.cobranca_id && (
                  <button className="btn-sm" onClick={() => void lancarCobrancaConsumo(c)}>Lançar cobrança</button>
                )}
                <button className="btn-sm btn-danger" onClick={() => void excluirContaConsumo(c)}>Excluir</button>
              </>
            )}
          />
          <h3 id="form-conta-consumo">{editandoContaId ? 'Editar conta de consumo' : 'Registrar conta de consumo'}</h3>
          <form onSubmit={registrarContaConsumo} className="form-narrow form-premium">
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
            <label>Status
              <select value={novaConta.status} onChange={(e) => setNovaConta({ ...novaConta, status: e.target.value })}>
                <option value="pendente">Pendente</option>
                <option value="nao_receber">Não receber</option>
                <option value="rateada">Rateada</option>
                <option value="paga">Paga</option>
                <option value="atrasada">Atrasada</option>
              </select>
            </label>
            <label>Parte da inquilina (R$) <input type="number" min={0} step="0.01" value={novaConta.parte_inquilina || ''} onChange={(e) => setNovaConta({ ...novaConta, parte_inquilina: Number(e.target.value) || 0 })} /></label>
            <label>Parte do proprietário (R$) <input type="number" min={0} step="0.01" value={novaConta.parte_proprietario || ''} onChange={(e) => setNovaConta({ ...novaConta, parte_proprietario: Number(e.target.value) || 0 })} /></label>
            <label>Observação <textarea rows={3} value={novaConta.observacao} onChange={(e) => setNovaConta({ ...novaConta, observacao: e.target.value })} placeholder="Ex.: NÃO RECEBER, pendente de confirmação, divisão…" /></label>
            <div className="acao-linha">
              <button type="submit">{editandoContaId ? 'Salvar conta' : 'Registrar conta'}</button>
              {editandoContaId && <button type="button" onClick={() => { setEditandoContaId(null); setNovaConta({ contrato_id: '', tipo: 'luz', concessionaria: '', leitura_anterior: 0, leitura_atual: 0, valor_total: 0, vencimento: hojeISO(), status: 'pendente', parte_inquilina: 0, parte_proprietario: 0, observacao: '' }) }}>Cancelar edição</button>}
            </div>
            <p className="muted">Conta marcada “não receber” não vira cobrança. Registrar/editar não envia nada para a inquilina.</p>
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
          <form onSubmit={salvarConfigLembretes} className="form-narrow form-premium">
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
          <div className="page-head"><h2 className="page-title">Gerenciador de acessos</h2><div className="add-actions">
            <button className="btn-add" onClick={() => { setNovoConvite({ ...novoConvite, papel: 'locador' }); irParaFormulario('form-convite') }}>+ Novo proprietário</button>
            <button className="btn-add btn-add-sec" onClick={() => { setNovoConvite({ ...novoConvite, papel: 'inquilino' }); irParaFormulario('form-convite') }}>+ Novo inquilino</button>
            <button className="btn-add btn-add-sec" onClick={() => irParaFormulario('form-convite')}>+ Novo convite</button>
          </div></div>
          <p className="muted">Todos os acessos num só lugar: quem entra, com qual papel, se está ativo e quando entrou pela última vez. Daqui você reenvia convite, reenvia o e-mail de redefinição de senha e ativa ou desativa um acesso — sem precisar abrir outra tela.</p>
          <h3 id="form-convite">Gerar convite — a pessoa cria a própria conta</h3>
          <p className="muted">Você não precisa criar a conta de ninguém: gere o código, mande o link, e a pessoa cria e-mail e senha sozinha. O código vale 7 dias e só pode ser usado uma vez.</p>
          <form onSubmit={gerarConvite} className="form-narrow form-premium">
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
          <p className="muted">Histórico geral e por imóvel. Na pasta do cliente ou em Imóveis, abra o histórico para corrigir data, título e descrição.</p>
          <Tabela linhas={auditoria} colunas={['data_evento', 'titulo', 'acao', 'entidade', 'imovel_id', 'usuario_nome', 'detalhe', 'origem']} vazio="Nenhuma ação registrada ainda." />
        </section>
      )}

      {aba === 'Seguros' && <Suspense fallback={<p className="carregando">Carregando…</p>}><Seguros /></Suspense>}
      </>
      )}
    </main>
    </div>
  )
}
