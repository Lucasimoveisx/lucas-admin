// Contas e comprovantes mensais + relatório demonstrativo por período.
// Página só da administração: o locador, o inquilino e o Portal nunca
// chegam aqui. É ligada ao menu pela aba "Documentos & Relatórios" no
// Admin.tsx (a aba só renderiza este componente).
// O relatório é montado na hora a partir das cobranças e dos documentos
// anexados; nada do relatório é salvo em tabela. A exportação em PDF
// usa a impressão do navegador (o usuário escolhe "Salvar como PDF").
import { useConfirmacao } from '../components/confirmacao'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { registrarAuditoria } from '../lib/auditoria'
import { formatarReais, formatarData, hojeISO } from '../lib/formatar'
import { ehLocacao, rotuloTipoContrato, tipoContrato } from '../lib/imoveis'
import { competenciaDoVencimento, ROTULO_METODO_CONDOMINIO, metodoCondominioDe } from '../lib/condominio'
import {
  listarDocumentos,
  enviarDocumento,
  baixarDocumento,
  excluirDocumento,
  erroDocumentoAmigavel,
  rotuloMes,
  montarRelatorio,
  ROTULO_TIPO_DOCUMENTO_FINANCEIRO,
  type DocumentoFinanceiro,
  type TipoDocumentoFinanceiro,
  type RelatorioDemonstrativo,
} from '../lib/documentosFinanceiros'

type Row = Record<string, unknown>

const MES_ATUAL = hojeISO().slice(0, 7)

function DescricaoCompacta({ texto }: { texto: string }) {
  const limpo = texto.trim()
  if (limpo.length <= 110) return <>{limpo}</>
  const resumo = `${limpo.slice(0, 107).trim()}…`
  return (
    <details className="descricao-compacta">
      <summary>{resumo}</summary>
      <p>{limpo}</p>
    </details>
  )
}

export default function DocumentosFinanceiros() {
  const confirmarAcao = useConfirmacao()
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [cobrancas, setCobrancas] = useState<Row[]>([])
  const [documentos, setDocumentos] = useState<DocumentoFinanceiro[]>([])
  const [prontos, setProntos] = useState(true)
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  // Formulário: anexar conta ou comprovante (arquivo é opcional).
  const [formContratoId, setFormContratoId] = useState('')
  const [formCompetencia, setFormCompetencia] = useState(MES_ATUAL)
  const [formTipo, setFormTipo] = useState<TipoDocumentoFinanceiro>('conta')
  const [formDescricao, setFormDescricao] = useState('')
  const [formValor, setFormValor] = useState(0)
  const [formData, setFormData] = useState(hojeISO())
  const [formCobrancaId, setFormCobrancaId] = useState('')
  const [formArquivo, setFormArquivo] = useState<File | null>(null)
  const [formVencimento, setFormVencimento] = useState('')
  const [formValorOrdinario, setFormValorOrdinario] = useState('')
  const [formValorFundo, setFormValorFundo] = useState('')
  const [formResponsavel, setFormResponsavel] = useState('a_classificar')
  const [formObservacao, setFormObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Lista: filtro por contrato e mês.
  const [filtroContratoId, setFiltroContratoId] = useState('')
  const [filtroCompetencia, setFiltroCompetencia] = useState(MES_ATUAL)

  // Relatório demonstrativo por período.
  const [relContratoId, setRelContratoId] = useState('')
  const [relInicio, setRelInicio] = useState(MES_ATUAL)
  const [relFim, setRelFim] = useState(MES_ATUAL)
  const [relatorio, setRelatorio] = useState<RelatorioDemonstrativo | null>(null)

  function limparMensagens() { setMsg(''); setErro('') }

  async function carregar() {
    const [i, c, co] = await Promise.all([
      supabase.from('imoveis').select('id,titulo').order('id'),
      supabase.from('contratos').select('*').order('id'),
      supabase.from('cobrancas').select('*').order('competencia', { ascending: false }),
    ])
    setImoveis((i.data ?? []) as Row[])
    setContratos((c.data ?? []) as Row[])
    setCobrancas((co.data ?? []) as Row[])
    try {
      setDocumentos(await listarDocumentos())
      setProntos(true)
    } catch (err) {
      setDocumentos([])
      setProntos(false)
      setErro(erroDocumentoAmigavel(err))
    }
  }

  useEffect(() => {
    void (async () => { await carregar(); setCarregando(false) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const contratosLocacao = contratos.filter((c) => ehLocacao(c))
  const cobrancasDoContratoForm = cobrancas.filter((c) => Number(c.contrato_id) === Number(formContratoId))
  const documentosFiltrados = documentos.filter(
    (d) => (!filtroContratoId || Number(d.contrato_id) === Number(filtroContratoId)) && (!filtroCompetencia || d.competencia === filtroCompetencia),
  )
  const contratoRel = contratosLocacao.find((c) => String(c.id) === relContratoId)
  const imovelRel = contratoRel ? imoveis.find((i) => Number(i.id) === Number(contratoRel.imovel_id)) : undefined

  function rotuloContrato(c: Row): string {
    const imovel = imoveis.find((i) => Number(i.id) === Number(c.imovel_id))
    return `${imovel ? String(imovel.titulo) : 'Imóvel'} — ${String(c.inquilino_nome)} (${rotuloTipoContrato(tipoContrato(c))})`
  }

  async function salvarDocumento(e: FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!formContratoId) return setErro('Escolha o contrato.')
    if (!/^\d{4}-\d{2}$/.test(formCompetencia)) return setErro('Escolha o mês (competência).')
    if (!formDescricao.trim()) return setErro('Descreva a conta ou o comprovante (ex.: boleto do condomínio, comprovante do IPTU).')
    if (!(formValor >= 0)) return setErro('Informe o valor (zero se não souber ainda).')
    if (!formData) return setErro('Informe a data.')
    setSalvando(true)
    try {
      const criado = await enviarDocumento({
        arquivo: formArquivo,
        contrato_id: Number(formContratoId),
        cobranca_id: formCobrancaId ? Number(formCobrancaId) : null,
        competencia: formCompetencia,
        tipo: formTipo,
        descricao: formDescricao,
        valor: formValor,
        data: formData,
        vencimento: formVencimento,
        valor_ordinario: formValorOrdinario === '' ? null : Number(formValorOrdinario),
        valor_fundo_reserva: formValorFundo === '' ? null : Number(formValorFundo),
        responsavel: formResponsavel,
        observacao: formObservacao,
      })
      await registrarAuditoria('criar', 'documentos_financeiros', criado.id, `${ROTULO_TIPO_DOCUMENTO_FINANCEIRO[formTipo]} — ${formDescricao.trim()} — ${formatarReais(formValor)} (${formCompetencia})`)
      setMsg(formArquivo ? 'Documento guardado com o arquivo anexo.' : 'Documento guardado (só os dados, sem arquivo). Você pode anexar o arquivo depois, excluindo este e guardando de novo com o arquivo.')
      setFormDescricao('')
      setFormValor(0)
      setFormData(hojeISO())
      setFormCobrancaId('')
      setFormArquivo(null)
      setFormVencimento(''); setFormValorOrdinario(''); setFormValorFundo(''); setFormResponsavel('a_classificar'); setFormObservacao('')
      setFiltroContratoId(formContratoId)
      setFiltroCompetencia(formCompetencia)
      await carregar()
    } catch (err) {
      setErro(erroDocumentoAmigavel(err))
    } finally {
      setSalvando(false)
    }
  }

  async function baixarClick(doc: DocumentoFinanceiro) {
    limparMensagens()
    try {
      const blob = await baixarDocumento(doc)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = doc.nome_arquivo ?? 'documento'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setErro(erroDocumentoAmigavel(err))
    }
  }

  async function excluirClick(doc: DocumentoFinanceiro) {
    if (!await confirmarAcao(`Excluir "${doc.descricao}" (${rotuloMes(doc.competencia)})? O registro e o arquivo anexo, quando houver, serão apagados. Essa ação não pode ser desfeita.`)) return
    limparMensagens()
    try {
      await excluirDocumento(doc)
      await registrarAuditoria('excluir', 'documentos_financeiros', doc.id, `${ROTULO_TIPO_DOCUMENTO_FINANCEIRO[doc.tipo]} — ${doc.descricao} (${doc.competencia})`)
      setMsg('Documento excluído.')
      await carregar()
    } catch (err) {
      setErro(erroDocumentoAmigavel(err))
    }
  }

  function gerarRelatorio(e: FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!contratoRel) return setErro('Escolha o contrato do relatório.')
    if (!/^\d{4}-\d{2}$/.test(relInicio) || !/^\d{4}-\d{2}$/.test(relFim)) return setErro('Escolha o mês inicial e o mês final.')
    if (relInicio > relFim) return setErro('O mês inicial não pode ser depois do mês final.')
    const cobs = cobrancas.filter((c) => Number(c.contrato_id) === Number(contratoRel.id))
    const docs = documentos.filter((d) => Number(d.contrato_id) === Number(contratoRel.id))
    setRelatorio(montarRelatorio(contratoRel, cobs, docs, relInicio, relFim))
  }

  function exportarPdf() {
    if (!relatorio) return
    window.print()
  }

  if (carregando) return <p className="carregando">Carregando seus dados…</p>

  return (
    <section>
      <style>{`@media print { body * { visibility: hidden; } #relatorio-demonstrativo, #relatorio-demonstrativo * { visibility: visible; } #relatorio-demonstrativo { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
      <div className="page-head"><h2 className="page-title">Contas, comprovantes e relatório</h2><div className="add-actions"><button type="button" className="btn-add" onClick={() => { setFormTipo('conta'); window.setTimeout(() => document.getElementById('form-documento')?.scrollIntoView({ behavior: 'smooth' }), 60) }}>+ Nova conta</button><button type="button" className="btn-add btn-add-sec" onClick={() => { setFormTipo('conta'); setFormDescricao('Condomínio'); window.setTimeout(() => document.getElementById('form-documento')?.scrollIntoView({ behavior: 'smooth' }), 60) }}>+ Novo condomínio</button><button type="button" className="btn-add btn-add-sec" onClick={() => window.setTimeout(() => document.getElementById('form-documento')?.scrollIntoView({ behavior: 'smooth' }), 60)}>+ Novo documento</button></div></div>
      <p className="muted">Todo mês, guarde aqui as contas (boleto do condomínio, guia do IPTU) e os comprovantes de pagamento de tudo — com ou sem arquivo anexo. Só você (administração) vê estes documentos. Nem o proprietário, nem a inquilina, nem o Portal veem nada daqui.</p>
      {!prontos && (
        <p className="erro-box">As contas e os comprovantes ainda não foram criados no banco — rode a migration 0009 no Supabase (SQL Editor). Enquanto isso, nada aqui pode ser guardado.</p>
      )}
      {msg && <p className="msg">{msg}</p>}
      {erro && <p className="erro-box">{erro}</p>}

      <h3 id="form-documento">Anexar conta ou comprovante</h3>
      <p className="muted">Preencha os dados e, se quiser, anexe o arquivo (PDF ou foto). Competência é o mês do gasto; vencimento pode cair no mês seguinte conforme a defasagem do contrato.
        {formContratoId && (() => { const c = contratos.find((x) => Number(x.id) === Number(formContratoId)); return c ? <> Método deste contrato: <strong>{ROTULO_METODO_CONDOMINIO[metodoCondominioDe(c)]}</strong>.</> : null })()}
      </p>
      <form onSubmit={(e) => void salvarDocumento(e)} className="form-grid form-premium">
        <label>Contrato
          <select required value={formContratoId} onChange={(e) => { setFormContratoId(e.target.value); setFormCobrancaId('') }}>
            <option value="">Escolha o contrato…</option>
            {contratosLocacao.map((c) => <option key={c.id as number} value={String(c.id)}>{rotuloContrato(c)}</option>)}
          </select>
        </label>
        {contratosLocacao.length === 0 && <p className="muted">Ainda não há contrato de locação cadastrado. Cadastre o contrato primeiro, na aba Contratos.</p>}
        <label>Mês (competência)
          <input type="month" required value={formCompetencia} onChange={(e) => setFormCompetencia(e.target.value)} />
          <small className="muted">Competência é o mês do gasto, não necessariamente o mês do vencimento.</small>
        </label>
        <label>Vencimento do boleto
          <input type="date" value={formVencimento} onChange={(e) => {
            setFormVencimento(e.target.value)
            const contrato = contratos.find((c) => Number(c.id) === Number(formContratoId))
            if (e.target.value && contrato) setFormCompetencia(competenciaDoVencimento(e.target.value, Number(contrato.condominio_defasagem_meses ?? 0)))
          }} />
        </label>
        <label>Tipo
          <select value={formTipo} onChange={(e) => setFormTipo(e.target.value as TipoDocumentoFinanceiro)}>
            <option value="conta">Conta (a pagar)</option>
            <option value="comprovante">Comprovante (já pago)</option>
          </select>
        </label>
        <label>Descrição
          <input required placeholder="Ex.: boleto do condomínio, guia do IPTU, comprovante do aluguel" value={formDescricao} onChange={(e) => setFormDescricao(e.target.value)} />
        </label>
        <label>Valor (R$)
          <input type="number" min="0" step="0.01" required value={formValor} onChange={(e) => setFormValor(Number(e.target.value))} />
        </label>
        <label>Data
          <input type="date" required value={formData} onChange={(e) => setFormData(e.target.value)} />
        </label>
        <label>Parcela ordinária (R$)
          <input type="number" min="0" step="0.01" placeholder="Só condomínio ordinário" value={formValorOrdinario} onChange={(e) => setFormValorOrdinario(e.target.value)} />
        </label>
        <label>Fundo de reserva (R$)
          <input type="number" min="0" step="0.01" placeholder="Responsabilidade do proprietário" value={formValorFundo} onChange={(e) => setFormValorFundo(e.target.value)} />
        </label>
        <label>Responsável
          <select value={formResponsavel} onChange={(e) => setFormResponsavel(e.target.value)}>
            <option value="a_classificar">A classificar</option>
            <option value="locador">Proprietário</option>
            <option value="locatario">Inquilina</option>
            <option value="compartilhado">Compartilhado / proporcional</option>
          </select>
        </label>
        <label>Observação
          <input placeholder="Ex.: competência novembro, vencimento dezembro" value={formObservacao} onChange={(e) => setFormObservacao(e.target.value)} />
        </label>
        <label>Vincular a uma cobrança (opcional)
          <select value={formCobrancaId} onChange={(e) => setFormCobrancaId(e.target.value)}>
            <option value="">Sem vínculo</option>
            {cobrancasDoContratoForm.map((c) => <option key={c.id as number} value={String(c.id)}>{String(c.competencia)} — {String(c.descricao)} — {formatarReais(Number(c.valor))} ({String(c.status)})</option>)}
          </select>
        </label>
        <label>Arquivo (opcional — PDF ou imagem)
          <input type="file" accept="application/pdf,image/*" onChange={(e) => setFormArquivo(e.target.files?.[0] ?? null)} />
        </label>
        <button type="submit" disabled={salvando || !prontos}>{salvando ? 'Guardando…' : 'Guardar documento'}</button>
      </form>

      <h3>Documentos guardados</h3>
      <div className="acao-linha">
        <label>Contrato
          <select value={filtroContratoId} onChange={(e) => setFiltroContratoId(e.target.value)}>
            <option value="">Todos os contratos</option>
            {contratosLocacao.map((c) => <option key={c.id as number} value={String(c.id)}>{rotuloContrato(c)}</option>)}
          </select>
        </label>
        <label>Mês
          <input type="month" value={filtroCompetencia} onChange={(e) => setFiltroCompetencia(e.target.value)} />
        </label>
      </div>
      {documentosFiltrados.length === 0 ? (
        <p className="muted">Nenhum documento neste filtro. Guarde o primeiro no formulário acima.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Mês</th><th>Tipo</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Ordinário</th><th>Data</th><th>Arquivo</th><th>Ações</th></tr></thead>
            <tbody>
              {documentosFiltrados.map((d) => (
                <tr key={d.id}>
                  <td data-label="Mês">{rotuloMes(d.competencia)}</td>
                  <td data-label="Tipo">{ROTULO_TIPO_DOCUMENTO_FINANCEIRO[d.tipo]}</td>
                  <td data-label="Descrição"><DescricaoCompacta texto={d.descricao} /></td>
                  <td data-label="Valor">{formatarReais(Number(d.valor))}</td>
                  <td data-label="Vencimento">{d.vencimento ? formatarData(d.vencimento) : '—'}</td>
                  <td data-label="Ordinário">{d.valor_ordinario === null || d.valor_ordinario === undefined ? '—' : formatarReais(Number(d.valor_ordinario))}</td>
                  <td data-label="Data">{formatarData(d.data)}</td>
                  <td data-label="Arquivo">{d.caminho ? (d.nome_arquivo ?? 'Anexo') : 'Só dados'}</td>
                  <td>
                    <div className="acao-linha">
                      {d.caminho && <button className="btn-sm" onClick={() => void baixarClick(d)}>Baixar</button>}
                      <button className="btn-sm btn-danger" onClick={() => void excluirClick(d)}>Excluir</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Relatório demonstrativo por período</h3>
      <p className="muted">Escolha o contrato e o período. O relatório mostra, mês a mês, aluguel, condomínio, IPTU, consumo e outros, o total, o que foi pago, o que falta, a taxa de administração e o líquido ao proprietário — e a lista das contas e comprovantes anexados no período. A taxa segue a regra do contrato: {contratoRel ? `${Number(contratoRel.taxa_admin_pct ?? 10)}% só a partir do ${Number(contratoRel.taxa_a_partir_do_aluguel ?? 2)}º aluguel recebido.` : '10% só a partir do 2º aluguel recebido.'}</p>
      <form onSubmit={gerarRelatorio} className="form-narrow form-premium">
        <label>Contrato
          <select required value={relContratoId} onChange={(e) => { setRelContratoId(e.target.value); setRelatorio(null) }}>
            <option value="">Escolha o contrato…</option>
            {contratosLocacao.map((c) => <option key={c.id as number} value={String(c.id)}>{rotuloContrato(c)}</option>)}
          </select>
        </label>
        <label>Mês inicial
          <input type="month" required value={relInicio} onChange={(e) => setRelInicio(e.target.value)} />
        </label>
        <label>Mês final
          <input type="month" required value={relFim} onChange={(e) => setRelFim(e.target.value)} />
        </label>
        <button type="submit">Gerar relatório</button>
      </form>

      {relatorio && contratoRel && (
        <div className="painel" id="relatorio-demonstrativo">
          <h3>Demonstrativo — {imovelRel ? String(imovelRel.titulo) : 'Imóvel'}</h3>
          <p>Inquilino(a): {String(contratoRel.inquilino_nome)} — Proprietário: {String(contratoRel.locador_nome)}</p>
          <p>Período: {rotuloMes(relInicio)} a {rotuloMes(relFim)} — Gerado em {formatarData(hojeISO())} — Lucas Imóveis X — Administração de Locações</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Mês</th><th>Aluguel</th><th>Condomínio</th><th>IPTU</th><th>Consumo</th><th>Outros</th><th>Total</th><th>Pago</th><th>Pendente</th><th>Taxa</th><th>Líquido</th><th>Situação</th></tr></thead>
              <tbody>
                {relatorio.linhas.map((l) => (
                  <tr key={l.competencia}>
                    <td>{rotuloMes(l.competencia)}</td>
                    <td>{formatarReais(l.aluguel)}</td>
                    <td>{formatarReais(l.condominio)}</td>
                    <td>{formatarReais(l.iptu)}</td>
                    <td>{formatarReais(l.consumo)}</td>
                    <td>{formatarReais(l.outros)}</td>
                    <td>{formatarReais(l.total)}</td>
                    <td>{formatarReais(l.pago)}</td>
                    <td>{formatarReais(l.pendente)}</td>
                    <td>{formatarReais(l.taxa)}</td>
                    <td>{formatarReais(l.liquido)}</td>
                    <td>{l.situacao}</td>
                  </tr>
                ))}
                <tr>
                  <td><strong>Total</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.aluguel)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.condominio)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.iptu)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.consumo)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.outros)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.total)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.pago)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.pendente)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.taxa)}</strong></td>
                  <td><strong>{formatarReais(relatorio.totais.liquido)}</strong></td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted">Taxa de administração: {Number(contratoRel.taxa_admin_pct ?? 10)}% sobre o aluguel pago, só a partir do {Number(contratoRel.taxa_a_partir_do_aluguel ?? 2)}º aluguel recebido. Líquido = recebido − taxa. Valores com base nas cobranças do sistema (canceladas não entram).</p>
          <h3>Contas e comprovantes anexados no período</h3>
          {relatorio.documentos.length === 0 ? (
            <p className="muted">Nenhuma conta ou comprovante anexado neste período.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Mês</th><th>Tipo</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Ordinário</th><th>Data</th><th>Arquivo</th></tr></thead>
                <tbody>
                  {relatorio.documentos.map((d) => (
                    <tr key={d.id}>
                      <td data-label="Mês">{rotuloMes(d.competencia)}</td>
                      <td data-label="Tipo">{ROTULO_TIPO_DOCUMENTO_FINANCEIRO[d.tipo]}</td>
                      <td data-label="Descrição"><DescricaoCompacta texto={d.descricao} /></td>
                      <td data-label="Valor">{formatarReais(Number(d.valor))}</td>
                      <td data-label="Data">{formatarData(d.data)}</td>
                      <td>{d.caminho ? 'Sim' : 'Não'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="acao-linha">
            <button className="btn-gold" onClick={exportarPdf}>Exportar PDF</button>
          </div>
          <p className="muted">Ao clicar, abre a impressão do navegador — escolha &quot;Salvar como PDF&quot; como destino. Só o relatório sai na impressão; o resto da tela não aparece.</p>
        </div>
      )}
    </section>
  )
}
