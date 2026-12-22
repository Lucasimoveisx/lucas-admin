// Seguros (apólices): a apólice de cada imóvel/contrato — a do Ap 307
// é o seguro incêndio, exigido pelo contrato de locação. Página só da
// administração: o locador, o inquilino e o Portal nunca chegam aqui.
// É ligada ao menu pela aba "Seguros" no Admin.tsx (a aba só renderiza
// este componente). O botão "Ler apólice (PDF)" lê o PDF no navegador
// (mesmo pdf.js do leitor de contratos) e mostra a revisão antes de
// preencher o formulário — nunca inventa dado que não foi lido; o que
// faltar fica em branco para preencher à mão. O lembrete de renovação
// aparece na Agenda (30 dias antes, 7 dias antes e no dia).
import { useConfirmacao } from '../components/confirmacao'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { registrarAuditoria } from '../lib/auditoria'
import { listarAnexos, enviarAnexo, baixarAnexo, urlVisualizarAnexo, excluirAnexo, erroAnexoAmigavel, ROTULO_TIPO_ANEXO, type AnexoContrato, type TipoAnexo } from '../lib/anexos'
import { formatarReais, formatarData } from '../lib/formatar'
import { rotuloTipoContrato, tipoContrato } from '../lib/imoveis'
import {
  listarSeguros,
  criarSeguro,
  atualizarSeguro,
  baixarApolice,
  urlVisualizarApolice,
  estadoPagamentoSeguro,
  saldoAssistenciaSeguro,
  ROTULO_STATUS_PAGAMENTO_SEGURO,
  excluirSeguro,
  erroSeguroAmigavel,
  lerApolice,
  linhasRevisaoApolice,
  diasAteRenovacao,
  renovacoesProximas,
  ROTULO_TIPO_SEGURO,
  type Seguro,
  type SeguroInput,
  type TipoSeguro,
  type ApoliceExtraida,
  type StatusPagamentoSeguro,
} from '../lib/seguros'

type Row = Record<string, unknown>

const DIAS_AVISO_PROXIMO = 60

export default function Seguros() {
  const confirmarAcao = useConfirmacao()
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [seguros, setSeguros] = useState<Seguro[]>([])
  const [prontos, setProntos] = useState(true)
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  // Formulário: apólice (arquivo é opcional; dá para guardar só os dados).
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formContratoId, setFormContratoId] = useState('')
  const [formImovelId, setFormImovelId] = useState('')
  const [formSeguradora, setFormSeguradora] = useState('')
  const [formNumero, setFormNumero] = useState('')
  const [formTipo, setFormTipo] = useState<TipoSeguro>('incendio')
  const [formCobertura, setFormCobertura] = useState('')
  const [formPremio, setFormPremio] = useState('')
  const [formInicio, setFormInicio] = useState('')
  const [formFim, setFormFim] = useState('')
  const [formRenovacao, setFormRenovacao] = useState('')
  const [formObservacao, setFormObservacao] = useState('')
  const [formSegurada, setFormSegurada] = useState('')
  const [formStatusPagamento, setFormStatusPagamento] = useState<StatusPagamentoSeguro>('a_confirmar')
  const [formVencimentoPremio, setFormVencimentoPremio] = useState('')
  const [formAssistenciaSaldo, setFormAssistenciaSaldo] = useState('')
  const [formAssistenciaValidade, setFormAssistenciaValidade] = useState('')
  const [formAssistenciaObservacao, setFormAssistenciaObservacao] = useState('')
  const [formAberto, setFormAberto] = useState(false)
  const [formArquivo, setFormArquivo] = useState<File | null>(null)
  const [removerArquivo, setRemoverArquivo] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Leitura do PDF da apólice.
  const [lendoPdf, setLendoPdf] = useState(false)
  const [leitura, setLeitura] = useState<ApoliceExtraida | null>(null)

  // Lista: filtro por contrato.
  const [filtroContratoId, setFiltroContratoId] = useState('')
  const [docsSeguro, setDocsSeguro] = useState<AnexoContrato[]>([])
  const [docSeguroSalvando, setDocSeguroSalvando] = useState(false)

  function limparMensagens() { setMsg(''); setErro('') }

  async function carregar() {
    const [i, c] = await Promise.all([
      supabase.from('imoveis').select('id,titulo').order('id'),
      supabase.from('contratos').select('*').order('id'),
    ])
    setImoveis((i.data ?? []) as Row[])
    setContratos((c.data ?? []) as Row[])
    try {
      setSeguros(await listarSeguros())
      setProntos(true)
    } catch (err) {
      setSeguros([])
      setProntos(false)
      setErro(erroSeguroAmigavel(err))
    }
    try {
      const todos = await listarAnexos()
      setDocsSeguro(todos.filter((a) => a.tipo_documento === 'boleto_seguro' || a.tipo_documento === 'comprovante_seguro' || a.tipo_documento === 'apolice'))
    } catch { setDocsSeguro([]) }
  }

  async function subirDocSeguro(seguro: Seguro, tipo: TipoAnexo, arquivo: File | null) {
    if (!arquivo) return
    limparMensagens()
    setDocSeguroSalvando(true)
    try {
      const contrato = contratos.find((c) => Number(c.id) === Number(seguro.contrato_id))
      const inquilino = contrato ? String(contrato.inquilino_nome) : (estadoPagamentoSeguro(seguro).segurada ?? 'Seguro')
      const anexo = await enviarAnexo({
        arquivo, tipo, inquilino_nome: inquilino, contrato_id: seguro.contrato_id,
        titulo: `${ROTULO_TIPO_ANEXO[tipo]} — apólice ${seguro.numero_apolice}`,
      })
      await registrarAuditoria('criar', 'anexos_contrato', anexo.id, anexo.titulo ?? anexo.nome_arquivo)
      setMsg(`${ROTULO_TIPO_ANEXO[tipo]} guardado na pasta completa do imóvel.`)
      await carregar()
    } catch (err) { setErro(erroAnexoAmigavel(err)) } finally { setDocSeguroSalvando(false) }
  }

  async function visualizarDocSeguro(a: AnexoContrato) {
    const janela = window.open('', '_blank')
    try {
      const url = await urlVisualizarAnexo(a)
      if (janela) janela.location.href = url
      else window.open(url, '_blank')
    } catch (err) { janela?.close(); setErro(erroAnexoAmigavel(err)) }
  }

  async function baixarDocSeguro(a: AnexoContrato) {
    try {
      const blob = await baixarAnexo(a)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = a.nome_arquivo; link.click()
      URL.revokeObjectURL(url)
    } catch (err) { setErro(erroAnexoAmigavel(err)) }
  }

  async function excluirDocSeguro(a: AnexoContrato) {
    if (!await confirmarAcao(`Excluir ${a.titulo || a.nome_arquivo} da pasta?`)) return
    try {
      await excluirAnexo(a)
      await registrarAuditoria('excluir', 'anexos_contrato', a.id, a.nome_arquivo)
      setMsg('Documento excluído da pasta.')
      await carregar()
    } catch (err) { setErro(erroAnexoAmigavel(err)) }
  }

  useEffect(() => {
    void (async () => { await carregar(); setCarregando(false) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const editando = editandoId !== null ? seguros.find((s) => s.id === editandoId) : undefined
  const segurosFiltrados = seguros.filter(
    (s) => !filtroContratoId || Number(s.contrato_id) === Number(filtroContratoId),
  )
  const proximas = renovacoesProximas(seguros, DIAS_AVISO_PROXIMO)
  const naoPagos = seguros.filter((s) => estadoPagamentoSeguro(s).status === 'nao_pago')
  const semArquivo = seguros.filter((s) => !s.arquivo)

  function rotuloContrato(c: Row): string {
    const imovel = imoveis.find((i) => Number(i.id) === Number(c.imovel_id))
    return `${imovel ? String(imovel.titulo) : 'Imóvel'} — ${String(c.inquilino_nome)} (${rotuloTipoContrato(tipoContrato(c))})`
  }

  function rotuloSeguro(s: Seguro): string {
    const imovel = imoveis.find((i) => Number(i.id) === Number(s.imovel_id))
    const contrato = contratos.find((c) => Number(c.id) === Number(s.contrato_id))
    if (contrato) return rotuloContrato(contrato)
    if (imovel) return String(imovel.titulo)
    return 'Sem vínculo'
  }

  function limparFormulario() {
    setEditandoId(null)
    setFormContratoId('')
    setFormImovelId('')
    setFormSeguradora('')
    setFormNumero('')
    setFormTipo('incendio')
    setFormCobertura('')
    setFormPremio('')
    setFormInicio('')
    setFormFim('')
    setFormRenovacao('')
    setFormObservacao('')
    setFormSegurada('')
    setFormStatusPagamento('a_confirmar')
    setFormVencimentoPremio('')
    setFormAssistenciaSaldo('')
    setFormAssistenciaValidade('')
    setFormAssistenciaObservacao('')
    setFormArquivo(null)
    setRemoverArquivo(false)
    setLeitura(null)
  }

  function aoTrocarContrato(valor: string) {
    setFormContratoId(valor)
    if (valor) {
      const contrato = contratos.find((c) => String(c.id) === valor)
      if (contrato && !formImovelId) setFormImovelId(String(contrato.imovel_id ?? ''))
    }
  }

  function aoTrocarFim(valor: string) {
    setFormFim(valor)
    // Renovação em branco usa o fim da vigência (é a regra mais comum).
    if (valor && !formRenovacao) setFormRenovacao(valor)
  }

  // ---------------------------------------------------------- leitura do PDF

  async function lerPdfClick() {
    limparMensagens()
    if (!formArquivo) return setErro('Escolha o PDF da apólice primeiro (no campo "Arquivo").')
    if (formArquivo.type !== 'application/pdf' && !/\.pdf$/i.test(formArquivo.name)) {
      return setErro('A leitura só funciona com PDF. Se a apólice for foto, preencha os dados à mão.')
    }
    setLendoPdf(true)
    try {
      const extraida = await lerApolice(formArquivo)
      setLeitura(extraida)
      if (extraida.semTexto) {
        setErro('Não consegui ler texto deste PDF — parece ser uma foto escaneada. Preencha os dados à mão no formulário.')
      } else if (!extraida.seguradora.valor && !extraida.numero_apolice.valor && !extraida.fim_vigencia.valor) {
        setErro('Li o PDF, mas não encontrei seguradora, número da apólice nem vigência. Confira a revisão abaixo e preencha o que faltar à mão.')
      } else {
        setMsg('Leitura pronta. Confira a revisão abaixo e clique em "Aplicar ao formulário" para preencher com os dados lidos.')
      }
    } catch (err) {
      setErro(erroSeguroAmigavel(err))
    } finally {
      setLendoPdf(false)
    }
  }

  function aplicarLeitura() {
    if (!leitura) return
    if (leitura.seguradora.valor) setFormSeguradora(leitura.seguradora.valor)
    if (leitura.numero_apolice.valor) setFormNumero(leitura.numero_apolice.valor)
    if (leitura.tipo.fonte && leitura.tipo.valor) setFormTipo(leitura.tipo.valor)
    if (leitura.cobertura.valor) setFormCobertura(leitura.cobertura.valor)
    if (leitura.premio.valor !== null) setFormPremio(String(leitura.premio.valor))
    if (leitura.inicio_vigencia.valor) setFormInicio(leitura.inicio_vigencia.valor)
    if (leitura.fim_vigencia.valor) {
      setFormFim(leitura.fim_vigencia.valor)
      if (!formRenovacao) setFormRenovacao(leitura.fim_vigencia.valor)
    }
    setMsg('Dados da apólice aplicados ao formulário. Confira tudo antes de guardar — o que ficou em branco, preencha à mão.')
    setLeitura(null)
  }

  // ---------------------------------------------------------- salvar / editar

  function montarInput(): SeguroInput | null {
    if (!formSeguradora.trim()) { setErro('Informe a seguradora.'); return null }
    if (!formNumero.trim()) { setErro('Informe o número da apólice.'); return null }
    return {
      contrato_id: formContratoId ? Number(formContratoId) : null,
      imovel_id: formImovelId ? Number(formImovelId) : null,
      seguradora: formSeguradora,
      numero_apolice: formNumero,
      tipo: formTipo,
      cobertura: formCobertura,
      premio: formPremio === '' ? null : Number(formPremio),
      inicio_vigencia: formInicio,
      fim_vigencia: formFim,
      data_renovacao: formRenovacao,
      observacao: formObservacao,
      segurada_nome: formSegurada,
      status_pagamento: formStatusPagamento,
      vencimento_premio: formVencimentoPremio,
      assistencia_saldo: formAssistenciaSaldo === '' ? null : Math.max(0, Number(formAssistenciaSaldo) || 0),
      assistencia_validade: formAssistenciaValidade,
      assistencia_observacao: formAssistenciaObservacao,
    }
  }

  async function salvarSeguro(e: FormEvent) {
    e.preventDefault()
    limparMensagens()
    const input = montarInput()
    if (!input) return
    setSalvando(true)
    try {
      if (editandoId !== null && editando) {
        const atualizado = await atualizarSeguro(editandoId, input, formArquivo, removerArquivo, editando.arquivo)
        await registrarAuditoria('editar', 'seguros', atualizado.id, `${atualizado.seguradora} — apólice ${atualizado.numero_apolice}`)
        setMsg('Apólice atualizada.')
      } else {
        const criado = await criarSeguro(input, formArquivo)
        await registrarAuditoria('criar', 'seguros', criado.id, `${criado.seguradora} — apólice ${criado.numero_apolice}`)
        setMsg(formArquivo ? 'Apólice guardada com o PDF anexo.' : 'Apólice guardada (só os dados, sem arquivo). Você pode anexar o PDF depois, editando a apólice.')
      }
      limparFormulario()
      setFormAberto(false)
      await carregar()
    } catch (err) {
      setErro(erroSeguroAmigavel(err))
    } finally {
      setSalvando(false)
    }
  }

  function editarClick(s: Seguro) {
    limparMensagens()
    setEditandoId(s.id)
    setFormContratoId(s.contrato_id ? String(s.contrato_id) : '')
    setFormImovelId(s.imovel_id ? String(s.imovel_id) : '')
    setFormSeguradora(s.seguradora)
    setFormNumero(s.numero_apolice)
    setFormTipo(s.tipo)
    setFormCobertura(s.cobertura ?? '')
    setFormPremio(s.premio === null ? '' : String(s.premio))
    setFormInicio(s.inicio_vigencia ?? '')
    setFormFim(s.fim_vigencia ?? '')
    setFormRenovacao(s.data_renovacao ?? '')
    setFormObservacao(s.observacao ?? '')
    const pagamento = estadoPagamentoSeguro(s)
    setFormSegurada(pagamento.segurada ?? '')
    setFormStatusPagamento(pagamento.status)
    setFormVencimentoPremio(pagamento.vencimento ?? '')
    const assistencia = saldoAssistenciaSeguro(s)
    setFormAssistenciaSaldo(assistencia.saldo === null ? '' : String(assistencia.saldo))
    setFormAssistenciaValidade(assistencia.validade ?? '')
    setFormAssistenciaObservacao(assistencia.observacao ?? '')
    setFormAberto(true)
    setFormArquivo(null)
    setRemoverArquivo(false)
    setLeitura(null)
    window.setTimeout(() => document.getElementById('form-seguro')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  async function visualizarClick(s: Seguro) {
    limparMensagens()
    const janela = window.open('', '_blank')
    try {
      const url = await urlVisualizarApolice(s)
      if (janela) janela.location.href = url
      else window.location.href = url
    } catch (err) {
      janela?.close()
      setErro(erroSeguroAmigavel(err))
    }
  }

  async function baixarClick(s: Seguro) {
    limparMensagens()
    try {
      const blob = await baixarApolice(s)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = s.nome_arquivo ?? 'apolice.pdf'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setErro(erroSeguroAmigavel(err))
    }
  }

  async function excluirClick(s: Seguro) {
    if (!await confirmarAcao(`Excluir a apólice ${s.numero_apolice} (${s.seguradora})? O registro e o PDF anexo, quando houver, serão apagados. Essa ação não pode ser desfeita.`)) return
    limparMensagens()
    try {
      await excluirSeguro(s)
      await registrarAuditoria('excluir', 'seguros', s.id, `${s.seguradora} — apólice ${s.numero_apolice}`)
      setMsg('Apólice excluída.')
      if (editandoId === s.id) limparFormulario()
      await carregar()
    } catch (err) {
      setErro(erroSeguroAmigavel(err))
    }
  }

  function textoDias(s: Seguro): string {
    const d = diasAteRenovacao(s)
    if (d === null) return 'Sem data de renovação'
    if (d < 0) return `Vencida há ${Math.abs(d)} dia${Math.abs(d) === 1 ? '' : 's'}`
    if (d === 0) return 'Vence hoje'
    if (d === 1) return 'Vence amanhã'
    return `Faltam ${d} dias`
  }

  if (carregando) return <p className="carregando">Carregando seus dados…</p>

  return (
    <section>
      <div className="page-head"><h2 className="page-title">Seguros</h2><div className="add-actions"><button type="button" className="btn-add" onClick={() => { limparFormulario(); setFormAberto(true); window.setTimeout(() => document.getElementById('form-seguro')?.scrollIntoView({ behavior: 'smooth' }), 60) }}>+ Nova apólice</button></div></div>
      <p className="muted">Apólice, boleto e PDF em um lugar só. Só a administração vê esta tela.</p>
      <div className="seguros-resumo" aria-label="Resumo dos seguros"><span><strong>{seguros.length}</strong> apólice(s)</span><span className={naoPagos.length ? 'alerta' : ''}><strong>{naoPagos.length}</strong> boleto(s) não pago(s)</span><span className={semArquivo.length ? 'alerta' : ''}><strong>{semArquivo.length}</strong> sem PDF anexo</span><span><strong>{proximas.length}</strong> renovação(ões) em até {DIAS_AVISO_PROXIMO} dias</span></div>
      {!prontos && (
        <p className="erro-box">Os seguros ainda não foram criados no banco — rode a migration 0012 no Supabase (SQL Editor). Enquanto isso, nada aqui pode ser guardado.</p>
      )}
      {msg && <p className="msg">{msg}</p>}
      {erro && <p className="erro-box">{erro}</p>}

      <h3>Apólices guardadas</h3>
      <div className="acao-linha">
        <label>Contrato
          <select value={filtroContratoId} onChange={(e) => setFiltroContratoId(e.target.value)}>
            <option value="">Todos os contratos</option>
            {contratos.map((c) => <option key={c.id as number} value={String(c.id)}>{rotuloContrato(c)}</option>)}
          </select>
        </label>
      </div>
      {segurosFiltrados.length === 0 ? (
        <p className="muted">Nenhuma apólice guardada neste filtro.</p>
      ) : (
        <div className="seguros-lista">
          {segurosFiltrados.map((s) => {
            const pagamento = estadoPagamentoSeguro(s)
            return (
              <article key={s.id} className={`seguro-card pagamento-${pagamento.status}`}>
                <div className="seguro-card-head">
                  <div>
                    <h4>{s.seguradora} — apólice {s.numero_apolice}</h4>
                    <p>{rotuloSeguro(s)}</p>
                  </div>
                  <span className={`seguro-status ${pagamento.status}`}>{pagamento.rotulo}</span>
                </div>
                <dl className="seguro-dados">
                  <div><dt>Segurada(o)</dt><dd>{pagamento.segurada ?? 'Não informado'}</dd></div>
                  <div><dt>Boleto</dt><dd>{s.premio === null ? '—' : formatarReais(Number(s.premio))}{pagamento.vencimento ? ` • venc. ${formatarData(pagamento.vencimento)}` : ' • vencimento não informado'}</dd></div>
                  <div><dt>Vigência</dt><dd>{s.inicio_vigencia && s.fim_vigencia ? `${formatarData(s.inicio_vigencia)} a ${formatarData(s.fim_vigencia)}` : '—'}</dd></div>
                  <div><dt>Renovação</dt><dd>{s.data_renovacao ? `${formatarData(s.data_renovacao)} (${textoDias(s)})` : '—'}</dd></div>
                  <div><dt>Tipo / cobertura</dt><dd>{ROTULO_TIPO_SEGURO[s.tipo]}{s.cobertura ? ` • ${s.cobertura}` : ''}</dd></div>
                  <div><dt>Documento</dt><dd>{s.arquivo ? (s.nome_arquivo ?? 'PDF anexo') : 'PDF ainda não anexado'}</dd></div>
                  <div><dt>Assistência</dt><dd>{saldoAssistenciaSeguro(s).rotulo}{saldoAssistenciaSeguro(s).validade ? ` • até ${formatarData(saldoAssistenciaSeguro(s).validade)}` : ''}{saldoAssistenciaSeguro(s).observacao ? ` • ${saldoAssistenciaSeguro(s).observacao}` : ''}</dd></div>
                </dl>
                {s.observacao && <p className="seguro-observacao">{s.observacao}</p>}
                <div className="acao-linha seguro-acoes">
                  {s.arquivo ? (<>
                    <button type="button" className="btn-gold" onClick={() => void visualizarClick(s)}>Visualizar apólice</button>
                    <button type="button" onClick={() => void baixarClick(s)}>Baixar PDF</button>
                  </>) : (
                    <button type="button" className="btn-gold" onClick={() => editarClick(s)}>Anexar PDF da apólice</button>
                  )}
                  <button type="button" onClick={() => editarClick(s)}>Editar / atualizar boleto</button>
                  <button type="button" className="btn-danger" onClick={() => void excluirClick(s)}>Excluir</button>
                </div>
                <div className="pasta-categoria">
                  <h4>Boleto e comprovante do seguro</h4>
                  {docsSeguro.filter((a) => Number(a.contrato_id) === Number(s.contrato_id) && a.tipo_documento !== 'apolice').length === 0 ? (
                    <p className="muted">Nenhum boleto/comprovante guardado ainda — anexe abaixo; fica também na pasta completa do imóvel.</p>
                  ) : docsSeguro.filter((a) => Number(a.contrato_id) === Number(s.contrato_id) && a.tipo_documento !== 'apolice').map((a) => (
                    <div key={a.id} className="acao-linha">
                      <span>{a.titulo || ROTULO_TIPO_ANEXO[a.tipo_documento]} — {a.nome_arquivo}</span>
                      <button type="button" className="btn-sm btn-gold" onClick={() => void visualizarDocSeguro(a)}>Visualizar</button>
                      <button type="button" className="btn-sm" onClick={() => void baixarDocSeguro(a)}>Baixar</button>
                      <button type="button" className="btn-sm btn-danger" onClick={() => void excluirDocSeguro(a)}>Excluir</button>
                    </div>
                  ))}
                  <div className="acao-linha">
                    <label className="btn-sm">Anexar boleto (PDF)
                      <input type="file" accept="application/pdf,.pdf" disabled={docSeguroSalvando} onChange={(e) => void subirDocSeguro(s, 'boleto_seguro', e.target.files?.[0] ?? null)} />
                    </label>
                    <label className="btn-sm">Anexar comprovante (PDF/JPG/PNG)
                      <input type="file" accept="application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png" disabled={docSeguroSalvando} onChange={(e) => void subirDocSeguro(s, 'comprovante_seguro', e.target.files?.[0] ?? null)} />
                    </label>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
{formAberto && (<>
      <h3 id="form-seguro">{editando ? `Editar apólice — ${editando.numero_apolice}` : 'Cadastrar apólice'}</h3>
      <p className="muted">Preencha os dados e, se quiser, anexe o PDF da apólice. Dá para guardar só os dados, sem arquivo — e dá para guardar os dados com o PDF junto. Para preencher sozinho, escolha o PDF no campo &quot;Arquivo&quot; e clique em &quot;Ler apólice (PDF)&quot;.</p>
      <form onSubmit={(e) => void salvarSeguro(e)} className="form-grid form-premium">
        <label>Contrato (opcional)
          <select value={formContratoId} onChange={(e) => aoTrocarContrato(e.target.value)}>
            <option value="">Sem contrato (só o imóvel)</option>
            {contratos.map((c) => <option key={c.id as number} value={String(c.id)}>{rotuloContrato(c)}</option>)}
          </select>
        </label>
        <label>Imóvel (opcional)
          <select value={formImovelId} onChange={(e) => setFormImovelId(e.target.value)}>
            <option value="">Sem imóvel vinculado</option>
            {imoveis.map((i) => <option key={i.id as number} value={String(i.id)}>{String(i.titulo)}</option>)}
          </select>
        </label>
        <label>Seguradora
          <input required placeholder="Ex.: Porto Seguro, SulAmérica" value={formSeguradora} onChange={(e) => setFormSeguradora(e.target.value)} />
        </label>
        <label>Número da apólice
          <input required placeholder="Ex.: 123456789" value={formNumero} onChange={(e) => setFormNumero(e.target.value)} />
        </label>
        <label>Tipo
          <select value={formTipo} onChange={(e) => setFormTipo(e.target.value as TipoSeguro)}>
            <option value="incendio">Incêndio</option>
            <option value="residencial">Residencial</option>
            <option value="outro">Outro</option>
          </select>
        </label>
        <label>Cobertura (opcional)
          <input placeholder="Ex.: incêndio, raio e explosão" value={formCobertura} onChange={(e) => setFormCobertura(e.target.value)} />
        </label>
        <label>Prêmio (R$, opcional)
          <input type="number" min="0" step="0.01" placeholder="0,00" value={formPremio} onChange={(e) => setFormPremio(e.target.value)} />
        </label>
        <label>Início da vigência
          <input type="date" value={formInicio} onChange={(e) => setFormInicio(e.target.value)} />
        </label>
        <label>Fim da vigência
          <input type="date" value={formFim} onChange={(e) => aoTrocarFim(e.target.value)} />
        </label>
        <label>Data de renovação
          <input type="date" value={formRenovacao} onChange={(e) => setFormRenovacao(e.target.value)} />
        </label>
        <p className="muted">Sem data de renovação? Ela usa o fim da vigência — é a regra mais comum.</p>
        <label>Segurada(o)
          <input placeholder="Nome de quem está na apólice" value={formSegurada} onChange={(e) => setFormSegurada(e.target.value)} />
        </label>
        <label>Boleto do prêmio
          <select value={formStatusPagamento} onChange={(e) => setFormStatusPagamento(e.target.value as StatusPagamentoSeguro)}>
            {Object.entries(ROTULO_STATUS_PAGAMENTO_SEGURO).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
        </label>
        <label>Vencimento do boleto
          <input type="date" value={formVencimentoPremio} onChange={(e) => setFormVencimentoPremio(e.target.value)} />
        </label>
        <label>Saldo de assistência (serviços)
          <input type="number" min="0" step="1" placeholder="Ex.: 1" value={formAssistenciaSaldo} onChange={(e) => setFormAssistenciaSaldo(e.target.value)} />
        </label>
        <label>Validade do saldo
          <input type="date" value={formAssistenciaValidade} onChange={(e) => setFormAssistenciaValidade(e.target.value)} />
        </label>
        <label>Observação da assistência
          <input placeholder="Ex.: agrupar itens na mesma ordem" value={formAssistenciaObservacao} onChange={(e) => setFormAssistenciaObservacao(e.target.value)} />
        </label>
        <label>Observação (opcional)
          <input placeholder="Ex.: seguro exigido pelo contrato de locação" value={formObservacao} onChange={(e) => setFormObservacao(e.target.value)} />
        </label>
        <label>Arquivo (opcional — PDF da apólice)
          <input type="file" accept="application/pdf" onChange={(e) => setFormArquivo(e.target.files?.[0] ?? null)} />
        </label>
        {editando?.arquivo && (
          <label>
            <input type="checkbox" checked={removerArquivo} onChange={(e) => setRemoverArquivo(e.target.checked)} /> Remover o PDF atual ({editando.nome_arquivo ?? 'anexo'})
          </label>
        )}
        <div className="acao-linha">
          <button type="button" onClick={() => void lerPdfClick()} disabled={lendoPdf || !formArquivo}>{lendoPdf ? 'Lendo…' : 'Ler apólice (PDF)'}</button>
          <button type="submit" disabled={salvando || !prontos}>{salvando ? 'Guardando…' : editando ? 'Salvar alterações' : 'Guardar apólice'}</button>
          {editando && <button type="button" onClick={() => { limparFormulario(); setFormAberto(false) }}>Cancelar edição</button>}
          {!editando && <button type="button" onClick={() => setFormAberto(false)}>Fechar formulário</button>}
        </div>
      </form>

      {leitura && (
        <div className="painel">
          <h3>Revisão da leitura — confira antes de aplicar</h3>
          <p className="muted">Lido de {leitura.paginas} página{leitura.paginas === 1 ? '' : 's'}. Nada foi inventado: o que ficou em branco, a leitura não encontrou — preencha à mão depois de aplicar.</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>O quê</th><th>Valor lido</th><th>Onde encontrei</th></tr></thead>
              <tbody>
                {linhasRevisaoApolice(leitura).map((l) => (
                  <tr key={l.rotulo}>
                    <td>{l.rotulo}{l.faltando ? ' (não encontrei)' : ''}</td>
                    <td>{l.valor}</td>
                    <td>{l.fonte ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="acao-linha">
            <button className="btn-gold" onClick={aplicarLeitura}>Aplicar ao formulário</button>
            <button type="button" onClick={() => setLeitura(null)}>Descartar leitura</button>
          </div>
        </div>
      )}

</>)}
    </section>
  )
}
