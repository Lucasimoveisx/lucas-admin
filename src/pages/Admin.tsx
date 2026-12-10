import { useEffect, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'
import { gerarPixCopiaCola, normalizarChavePix, type TipoChavePix } from '../lib/pix'
import { qrCodePix, baixarDataUrl } from '../lib/qrcode'
import { prorataDias, porLeitura, porRateio, valorMensalComProrata, taxaAdministracao } from '../lib/proporcional'
import { exportarBackup, validarBackup, baixarJson, type BackupFile } from '../lib/backup'
import { registrarAuditoria } from '../lib/auditoria'
import {
  listarConvites,
  criarConvite,
  revogarConvite,
  copiarTexto,
  linkConvite,
  linkEmailConvite,
  statusConvite,
  ROTULO_PAPEL,
  type Convite,
  type Papel,
} from '../lib/convites'

type Row = Record<string, unknown>
const ABAS = ['Visão Geral', 'Imóveis', 'Contratos', 'Financeiro', 'Chamados', 'Demandas', 'Boletos & Pix', 'Consumo', 'Lembretes', 'Backup & Segurança', 'Acessos / Convites', 'Auditoria'] as const

// Rótulo curto das abas no celular (<640px): só a primeira palavra.
const ROTULO_CURTO: Record<string, string> = {
  'Visão Geral': 'Visão',
  'Boletos & Pix': 'Boletos',
  'Backup & Segurança': 'Backup',
  'Acessos / Convites': 'Acessos',
}

function Tabela({ linhas, colunas }: { linhas: Row[]; colunas: string[] }) {
  if (!linhas.length) return <p className="muted">Nenhum registro.</p>
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>{colunas.map((c) => <td key={c}>{String(l[c] ?? '')}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Admin({ perfil, onSair }: { perfil: Profile; onSair: () => void }) {
  const [aba, setAba] = useState<(typeof ABAS)[number]>('Visão Geral')
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [cobrancas, setCobrancas] = useState<Row[]>([])
  const [boletos, setBoletos] = useState<Row[]>([])
  const [chamados, setChamados] = useState<Row[]>([])
  const [consumo, setConsumo] = useState<Row[]>([])
  const [acessos, setAcessos] = useState<Row[]>([])
  const [convites, setConvites] = useState<Convite[]>([])
  const [auditoria, setAuditoria] = useState<Row[]>([])
  const [config, setConfig] = useState<Row | null>(null)
  const [msg, setMsg] = useState('')
  const [qr, setQr] = useState('')

  async function carregar() {
    const [i, c, co, b, ch, cs, a, au, cfg] = await Promise.all([
      supabase.from('imoveis').select('*').order('id'),
      supabase.from('contratos').select('*').order('id'),
      supabase.from('cobrancas').select('*').order('vencimento'),
      supabase.from('boletos').select('*').order('id'),
      supabase.from('chamados').select('*').order('id'),
      supabase.from('contas_consumo').select('*').order('id'),
      supabase.from('profiles').select('id,nome,email,telefone,papel,responsavel,ativo'),
      supabase.from('auditoria').select('*').order('id', { ascending: false }).limit(50),
      supabase.from('config_lembretes').select('*').limit(1).single(),
    ])
    setImoveis((i.data ?? []) as Row[]); setContratos((c.data ?? []) as Row[])
    setCobrancas((co.data ?? []) as Row[]); setBoletos((b.data ?? []) as Row[])
    setChamados((ch.data ?? []) as Row[]); setConsumo((cs.data ?? []) as Row[])
    setAcessos((a.data ?? []) as Row[]); setAuditoria((au.data ?? []) as Row[])
    setConfig((cfg.data ?? null) as Row | null)
    try {
      setConvites(await listarConvites())
    } catch {
      setConvites([]) // tabela convites ainda não criada (rode a migration 0002)
    }
  }
  useEffect(() => { carregar() }, [])

  // --- Imóvel / contrato (cadastro mínimo; campos completos no formulário) ---
  const [imovel, setImovel] = useState({ titulo: '', endereco: '', proprietario_nome: '', aluguel: 0, condominio: 0, iptu_mensal: 0 })
  async function salvarImovel(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('imoveis').insert({ ...imovel, iptu_parcela_a_confirmar: true, status: 'vago' })
    if (error) return setMsg(error.message)
    await registrarAuditoria('criar', 'imoveis', undefined, imovel.titulo)
    setMsg('Imóvel cadastrado.'); carregar()
  }

  // --- Gerar cobranças do mês: vigência + pró-rata; IPTU só se confirmado ---
  async function gerarCobrancasMes(competencia: string) {
    let geradas = 0
    for (const ct of contratos as Row[]) {
      if (ct.status !== 'ativo') continue
      const imovel = imoveis.find((i) => i.id === ct.imovel_id)
      const r = valorMensalComProrata(Number(ct.aluguel), String(ct.inicio), String(ct.fim), competencia)
      if (r.valor <= 0) continue
      const { error } = await supabase.from('cobrancas').insert({
        contrato_id: ct.id, competencia, tipo: 'aluguel',
        descricao: `Aluguel ${competencia}${r.prorata ? ' (pró-rata)' : ''}`,
        valor: r.valor, vencimento: `${competencia}-${String(ct.dia_vencimento).padStart(2, '0')}`,
      })
      if (!error) geradas++
      // IPTU: só gera se NÃO for parcela a confirmar
      if (imovel && !imovel.iptu_parcela_a_confirmar && Number(imovel.iptu_mensal) > 0) {
        await supabase.from('cobrancas').insert({
          contrato_id: ct.id, competencia, tipo: 'iptu', descricao: `IPTU ${competencia}`,
          valor: Number(imovel.iptu_mensal), vencimento: `${competencia}-${String(ct.dia_vencimento).padStart(2, '0')}`,
        })
      }
    }
    await registrarAuditoria('gerar_cobranca', 'cobrancas', undefined, `${competencia}: ${geradas} geradas`)
    setMsg(`${geradas} cobrança(s) gerada(s) para ${competencia}.`); carregar()
  }

  // --- Gerar Pix: chave validada/normalizada; boleto segue simulado ---
  const [pixForm, setPixForm] = useState({ cobranca_id: '', beneficiario: '', cidade: 'Jundiai', chave: '', tipo: 'cpf' as TipoChavePix, valor: 0 })
  async function gerarPix(e: React.FormEvent) {
    e.preventDefault()
    try {
      const chave = normalizarChavePix(pixForm.chave, pixForm.tipo)
      const codigo = gerarPixCopiaCola({ chavePix: chave, tipoChave: pixForm.tipo, beneficiario: pixForm.beneficiario, cidade: pixForm.cidade, valor: pixForm.valor })
      const { error } = await supabase.from('boletos').insert({
        cobranca_id: pixForm.cobranca_id ? Number(pixForm.cobranca_id) : null,
        beneficiario: pixForm.beneficiario, pagador_nome: '', valor: pixForm.valor,
        vencimento: new Date().toISOString().slice(0, 10), chave_pix: chave, tipo_chave_pix: pixForm.tipo,
        cidade: pixForm.cidade, pix_copia_cola: codigo, linha_digitavel_simulada: 'BOLETO SIMULADO — NÃO COMPENSA EM BANCO',
      })
      if (error) throw new Error(error.message)
      setQr(await qrCodePix(codigo))
      await registrarAuditoria('gerar_pix', 'boletos', undefined, `R$ ${pixForm.valor.toFixed(2)} para ${pixForm.beneficiario}`)
      setMsg('Pix gerado. Confira o QR Code abaixo.'); carregar()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erro ao gerar Pix.')
    }
  }

  // --- Calculadora proporcional (consumo) ---
  const [calc, setCalc] = useState({ metodo: 'prorata_dias' as const, valorTotal: 0, diasOcupados: 0, diasPeriodo: 30, leituraAnterior: 0, leituraAtual: 0, tarifa: 0, percentual: 100 })
  function calcular() {
    try {
      const r = calc.metodo === 'prorata_dias'
        ? prorataDias(calc.valorTotal, calc.diasOcupados, calc.diasPeriodo)
        : calc.metodo === 'leitura'
          ? porLeitura(calc.leituraAnterior, calc.leituraAtual, calc.tarifa)
          : porRateio(calc.valorTotal, { percentual: calc.percentual })
      setMsg(`${r.explicacao}`)
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Erro no cálculo.') }
  }

  // --- Convites: Lucas gera o código; a pessoa cria a própria conta ---
  const [novoConvite, setNovoConvite] = useState({ papel: 'inquilino' as Papel, email_permitido: '', nome_sugerido: '', contrato_id: '', imovel_id: '' })
  const [ultimoConvite, setUltimoConvite] = useState<Convite | null>(null)
  async function gerarConvite(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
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
      setMsg(err instanceof Error ? err.message : 'Erro ao gerar convite. Rode a migration 0002 no Supabase.')
    }
  }
  async function revogar(id: number) {
    if (!confirm('Revogar este convite? Ele não poderá mais ser usado.')) return
    await revogarConvite(id)
    setMsg('Convite revogado.')
    carregar()
  }

  async function exportar() {
    const b = await exportarBackup()
    baixarJson(`backup-admin-${new Date().toISOString().slice(0, 10)}.json`, b)
    await registrarAuditoria('exportar_backup')
    setMsg('Backup exportado (JSON com checksum SHA-256).')
  }
  async function restaurar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f || !perfil.responsavel) return setMsg('Só o responsável restaura backup.')
    if (!confirm('Restaurar substitui todos os dados atuais. Confirmar?')) return
    const arquivo = JSON.parse(await f.text()) as BackupFile
    await validarBackup(arquivo)
    setMsg('Backup válido (checksum confere). Restauração completa exige service_role — veja README, seção Backup.')
  }

  const totalReceber = cobrancas.filter((c) => c.status === 'pendente').reduce((s, c) => s + Number(c.valor), 0)
  const totalRecebido = cobrancas
    .filter((c) => ['pago', 'recebido', 'baixado'].includes(String(c.status)))
    .reduce((s, c) => s + Number(c.valor), 0)
  const contratosAtivos = contratos.filter((c) => c.status === 'ativo')
  const chamadosAbertos = chamados.filter((c) => ['aberto', 'em_analise', 'em análise'].includes(String(c.status)))
  const consumoPendente = consumo.filter((c) => c.status === 'pendente')
  const hoje = new Date().toISOString().slice(0, 10)
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const proximosVencimentos = cobrancas
    .filter((c) => c.status === 'pendente')
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
    .slice(0, 5)
  const inadimplencia = cobrancas.filter((c) => c.status === 'pendente' && String(c.vencimento) < hoje)
  const em90Dias = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const contratosVencendo = contratos.filter(
    (c) => String(c.fim) >= hoje && String(c.fim) <= em90Dias,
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
  const formatarReais = (v: number) => `R$ ${v.toFixed(2)}`

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {perfil.nome} ({perfil.papel}{perfil.responsavel ? ' • responsável' : ''})</p>
          <nav className="app-nav">
            {ABAS.map((a) => (
              <button key={a} onClick={() => setAba(a)} className={`tab${aba === a ? ' tab-active' : ''}`}>
                <span className="tab-full">{a}</span>
                <span className="tab-short">{ROTULO_CURTO[a] ?? a.split(' ')[0]}</span>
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

      {aba === 'Visão Geral' && (
        <div>
          <h2 className="page-title">Mês de {mesNome}</h2>
          <div className="kpi-grid">
            <div className="kpi"><p className="kpi-label">A receber</p><p className="kpi-value">{formatarReais(totalReceber)}</p><p className="kpi-sub">{cobrancas.filter((c) => c.status === 'pendente').length} cobrança(s) pendente(s)</p></div>
            <div className="kpi"><p className="kpi-label">Recebido</p><p className="kpi-value">{formatarReais(totalRecebido)}</p><p className="kpi-sub">Cobranças pagas / baixadas</p></div>
            <div className="kpi"><p className="kpi-label">Imóveis</p><p className="kpi-value">{imoveis.length}</p><p className="kpi-sub">{imoveis.filter((i) => i.status === 'alugado').length} alugado(s)</p></div>
            <div className="kpi"><p className="kpi-label">Sua taxa do mês</p><p className="kpi-value">{formatarReais(contratosAtivos.reduce((s, c) => s + Number(c.aluguel) * 0.1, 0))}</p><p className="kpi-sub">10% — só a partir do 2º aluguel recebido</p></div>
          </div>
          <div className="mini-grid">
            <div className="mini-stat"><p className="mini-value">{imoveis.length}</p><p className="mini-label">Imóveis</p></div>
            <div className="mini-stat"><p className="mini-value">{contratosAtivos.length}</p><p className="mini-label">Contratos ativos</p></div>
            <div className="mini-stat"><p className="mini-value">{chamadosAbertos.length}</p><p className="mini-label">Chamados abertos</p></div>
            <div className="mini-stat"><p className="mini-value">{chamadosAbertos.length}</p><p className="mini-label">Demandas abertas</p></div>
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
                  {proximosVencimentos.map((c) => <li key={c.id as number}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — vence {String(c.vencimento)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Inadimplência</h3>
              {inadimplencia.length === 0 ? <p className="muted">Nenhuma cobrança vencida.</p> : (
                <ul className="section-list">
                  {inadimplencia.map((c) => <li key={c.id as number}>{String(c.descricao)} — {formatarReais(Number(c.valor))} — venceu {String(c.vencimento)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Contratos vencendo em até 90 dias</h3>
              {contratosVencendo.length === 0 ? <p className="muted">Nenhum contrato vencendo em até 90 dias.</p> : (
                <ul className="section-list">
                  {contratosVencendo.map((c) => <li key={c.id as number}>{String(c.inquilino_nome)} — termina em {String(c.fim)}</li>)}
                </ul>
              )}
            </section>
            <section>
              <h3>Demandas abertas</h3>
              {chamadosAbertos.length === 0 ? <p className="muted">Nenhuma demanda aberta.</p> : (
                <ul className="section-list">
                  {chamadosAbertos.slice(0, 5).map((c) => <li key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — {String(c.status)}</li>)}
                </ul>
              )}
              <p className="muted">Taxa de administração: 10% — só a partir do 2º aluguel recebido (configurável por contrato). Exemplo — taxa: {taxaAdministracao(1000, 1).explicacao} | {taxaAdministracao(1000, 2).explicacao}</p>
            </section>
          </div>
        </div>
      )}

      {aba === 'Imóveis' && (
        <section>
          <Tabela linhas={imoveis} colunas={['id', 'titulo', 'endereco', 'proprietario_nome', 'aluguel', 'condominio', 'iptu_mensal', 'status']} />
          <h3>Cadastrar imóvel</h3>
          <form onSubmit={salvarImovel} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
            <input required placeholder="Título (ex.: Ap. 101 — Condomínio Exemplo)" value={imovel.titulo} onChange={(e) => setImovel({ ...imovel, titulo: e.target.value })} />
            <input required placeholder="Endereço" value={imovel.endereco} onChange={(e) => setImovel({ ...imovel, endereco: e.target.value })} />
            <input required placeholder="Proprietário" value={imovel.proprietario_nome} onChange={(e) => setImovel({ ...imovel, proprietario_nome: e.target.value })} />
            <label>Aluguel <input type="number" value={imovel.aluguel} onChange={(e) => setImovel({ ...imovel, aluguel: Number(e.target.value) })} /></label>
            <label>Condomínio <input type="number" value={imovel.condominio} onChange={(e) => setImovel({ ...imovel, condominio: Number(e.target.value) })} /></label>
            <label>IPTU mensal (fica como parcela a confirmar até você confirmar) <input type="number" value={imovel.iptu_mensal} onChange={(e) => setImovel({ ...imovel, iptu_mensal: Number(e.target.value) })} /></label>
            <button type="submit">Salvar imóvel</button>
          </form>
        </section>
      )}

      {aba === 'Contratos' && <section><Tabela linhas={contratos} colunas={['id', 'inquilino_nome', 'locador_nome', 'inicio', 'fim', 'aluguel', 'taxa_a_partir_do_aluguel', 'codigo_portal', 'status']} /><p>O código do portal é gerado automaticamente no cadastro (6 caracteres). Cadastre o contrato com e-mail do inquilino para os lembretes.</p></section>}

      {aba === 'Financeiro' && (
        <section>
          <Tabela linhas={cobrancas} colunas={['id', 'competencia', 'tipo', 'descricao', 'valor', 'vencimento', 'status']} />
          <p><button onClick={() => gerarCobrancasMes(new Date().toISOString().slice(0, 7))}>Gerar cobranças do mês atual</button> — respeita vigência, pró-rata no 1º/último mês e IPTU só se confirmado.</p>
        </section>
      )}

      {aba === 'Boletos & Pix' && (
        <section>
          <Tabela linhas={boletos} colunas={['id', 'beneficiario', 'valor', 'vencimento', 'tipo_chave_pix', 'status']} />
          <p className="aviso">Boleto bancário: SIMULADO — sem convênio, não compensa em banco. Pague só pelo Pix.</p>
          <h3>Gerar Pix (cola e QR Code)</h3>
          <form onSubmit={gerarPix} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
            <input placeholder="ID da cobrança (opcional)" value={pixForm.cobranca_id} onChange={(e) => setPixForm({ ...pixForm, cobranca_id: e.target.value })} />
            <input required placeholder="Beneficiário" value={pixForm.beneficiario} onChange={(e) => setPixForm({ ...pixForm, beneficiario: e.target.value })} />
            <input required placeholder="Cidade" value={pixForm.cidade} onChange={(e) => setPixForm({ ...pixForm, cidade: e.target.value })} />
            <select value={pixForm.tipo} onChange={(e) => setPixForm({ ...pixForm, tipo: e.target.value as TipoChavePix })}>
              <option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="telefone">Telefone</option><option value="email">E-mail</option><option value="aleatoria">Aleatória</option>
            </select>
            <input required placeholder="Chave Pix" value={pixForm.chave} onChange={(e) => setPixForm({ ...pixForm, chave: e.target.value })} />
            <label>Valor <input required type="number" step="0.01" value={pixForm.valor || ''} onChange={(e) => setPixForm({ ...pixForm, valor: Number(e.target.value) })} /></label>
            <button type="submit">Gerar Pix + QR Code</button>
          </form>
          {qr && <div><img src={qr} alt="QR Code Pix" width={220} /><p><button onClick={() => baixarDataUrl(qr, 'pix-qrcode.png')}>Baixar QR Code (PNG)</button></p></div>}
        </section>
      )}

      {aba === 'Chamados' && <section><Tabela linhas={chamados} colunas={['protocolo', 'tipo', 'titulo', 'prioridade', 'status']} /><p>A administração recebe, classifica (arts. 22/23 da Lei do Inquilinato) e direciona — não orça, não contrata e não gerencia obra.</p></section>}

      {aba === 'Demandas' && (
        <section>
          <h3>Demandas — receber, classificar e direcionar</h3>
          <p className="muted">Toda demanda vira um chamado com protocolo. A administração recebe, classifica de quem é a responsabilidade (arts. 22/23 da Lei do Inquilinato) e direciona ao responsável — não orça, não contrata e não gerencia obra, nem para orçamentos.</p>
          <p>Demandas abertas: <strong>{chamadosAbertos.length}</strong> • Total de demandas: <strong>{chamados.length}</strong></p>
          <Tabela linhas={chamados} colunas={['protocolo', 'tipo', 'titulo', 'prioridade', 'status']} />
        </section>
      )}

      {aba === 'Consumo' && (
        <section>
          <Tabela linhas={consumo} colunas={['id', 'tipo', 'concessionaria', 'leitura_anterior', 'leitura_atual', 'consumo', 'valor_total', 'vencimento', 'status']} />
          <h3>Calculadora proporcional</h3>
          <select value={calc.metodo} onChange={(e) => setCalc({ ...calc, metodo: e.target.value as typeof calc.metodo })}>
            <option value="prorata_dias">Pró-rata por dias de ocupação</option>
            <option value="leitura">Por leitura do medidor</option>
            <option value="rateio">Por rateio (percentual)</option>
          </select>
          <div style={{ display: 'grid', gap: 8, maxWidth: 420, marginTop: 8 }}>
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
          <p>Envio automático: <strong>{config?.geral_ativo ? 'LIGADO' : 'DESLIGADO'}</strong> (começa desligado). Dias antes: {String(config?.dias_antes ?? 5)} • No dia: {config?.enviar_no_dia ? 'sim' : 'não'} • Dias depois: {String(config?.dias_depois ?? 1)}</p>
          <p>Modelo de e-mail (editável na tabela config_lembretes): assunto e corpo com {'{{inquilino}}'}, {'{{imovel}}'}, {'{{valor}}'}, {'{{vencimento}}'}, {'{{pix}}'}.</p>
          <p>O disparo real é feito por uma Edge Function / rotina agendada (veja README). Com tudo desligado, nada é enviado.</p>
        </section>
      )}

      {aba === 'Backup & Segurança' && (
        <section>
          <p><button onClick={exportar}>Exportar backup (JSON + checksum SHA-256)</button></p>
          <p>Restaurar backup (só o responsável): <input type="file" accept=".json" onChange={restaurar} /></p>
          <p>Senhas nunca entram no backup. Restauração completa exige service_role — veja README.</p>
        </section>
      )}

      {aba === 'Acessos / Convites' && (
        <section>
          <h3>Gerar convite — a pessoa cria a própria conta</h3>
          <p>Você não precisa criar a conta de ninguém: gere o código, mande o link, e a pessoa cria e-mail e senha sozinha. O código vale 7 dias e só pode ser usado uma vez.</p>
          <form onSubmit={gerarConvite} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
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
                {contratos.map((c) => <option key={c.id as number} value={String(c.id)}>Contrato {String(c.id)} — {String(c.inquilino_nome)}</option>)}
              </select>
            </label>
            <label>
              Vincular imóvel (locador)
              <select value={novoConvite.imovel_id} onChange={(e) => setNovoConvite({ ...novoConvite, imovel_id: e.target.value })}>
                <option value="">Sem vínculo</option>
                {imoveis.map((i) => <option key={i.id as number} value={String(i.id)}>{String(i.titulo)}</option>)}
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
                    <td>{statusConvite(cv)}</td>
                    <td>
                      <button onClick={() => { copiarTexto(linkConvite(cv.codigo)); setMsg('Link copiado.') }}>Copiar link</button>{' '}
                      <a href={linkEmailConvite(cv)}>Reenviar</a>{' '}
                      {statusConvite(cv) === 'pendente' && <button onClick={() => void revogar(cv.id)}>Revogar</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
          <h3>Acessos já criados</h3>
          <Tabela linhas={acessos} colunas={['nome', 'email', 'telefone', 'papel', 'responsavel', 'ativo']} />
          <p>Quem esquecer a senha pede ao responsável, que redefine. O primeiro acesso (Lucas, responsável) é criado no Supabase — depois disso, todo mundo entra por convite.</p>
        </section>
      )}

      {aba === 'Auditoria' && <section><Tabela linhas={auditoria} colunas={['acao', 'entidade', 'usuario_nome', 'detalhe', 'created_at']} /></section>}
    </main>
    </div>
  )
}
