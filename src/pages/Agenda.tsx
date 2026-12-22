// Agenda — calendário automático da administração.
//
// O que ela mostra, sem o Lucas precisar cadastrar nada:
// - cobranças (enviar, vencer, tolerância, atraso com encargos);
// - ciclo mensal (pedir demonstrativos dia 1º, gerar cobranças dias 1–2,
//   demonstrativo ao proprietário no 5º dia útil após o vencimento);
// - contratos (chaves, prazo do laudo, reajuste, fim de vigência);
// - chamados abertos; lembretes de e-mail (antes/no dia/depois).
//
// Tudo editável e controlável pelo Lucas (nada travado):
// - tarefas manuais: criar, editar, excluir, concluir e adiar;
// - eventos automáticos: marcar como feito, ignorar e adiar;
// - interruptores por categoria (desligar o que ele não quiser ver);
// - filtros por categoria e por contrato.
// O estado fica no banco (tarefas_agenda, agenda_conclusoes,
// agenda_config) — a Alice vê o mesmo que o Lucas.
import { useConfirmacao } from '../components/confirmacao'
import { useMemo, useState, type FormEvent } from 'react'
import { supabase, type Profile } from '../lib/supabase'
import { formatarData, formatarDataHora, formatarReais, hojeISO, somarDias } from '../lib/formatar'
import { registrarAuditoria } from '../lib/auditoria'
import {
  montarMensagemWhatsApp,
  copiarParaAreaTransferencia,
  registrarEnvioWhatsApp,
  jaEnviado,
  ROTULO_MOMENTO,
} from '../lib/whatsapp'
import { ehLocacao } from '../lib/imoveis'
import {
  CATEGORIAS,
  ROTULO_CATEGORIA,
  ROTULO_PRIORIDADE,
  nomeMesCompetencia,
  type CategoriaEvento,
  type EventoAgenda,
  type Row,
} from '../lib/agenda'

interface AgendaProps {
  perfil: Profile
  eventos: EventoAgenda[] // pendentes (estado e categorias já aplicados)
  resolvidos: EventoAgenda[] // feitos/ignorados (para desfazer)
  tarefas: Row[]
  contratos: Row[]
  agendaPronta: boolean // migration 0007 aplicada?
  agendaConfig: Row | null
  categoriasDesligadas: string[]
  configLembretes: Row | null // modelo do lembrete (base da mensagem do WhatsApp)
  historicoEnvios: Row[] // envios_lembrete: para não registrar o mesmo envio 2x
  onRecarregar: () => void
  onIrParaAba: (aba: string) => void
}

const DIAS_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

function mesAtualISO(): string {
  return hojeISO().slice(0, 7)
}

/** Grade do mês: semanas (segunda a domingo), cada dia YYYY-MM-DD ou null. */
function gradeMes(mes: string): (string | null)[][] {
  const [ano, m] = mes.split('-').map(Number)
  const primeiro = new Date(ano, m - 1, 1)
  // 0 = domingo ... 6 = sábado; queremos segunda = 0.
  const deslocamento = (primeiro.getDay() + 6) % 7
  const diasNoMes = new Date(ano, m, 0).getDate()
  const celulas: (string | null)[] = []
  for (let i = 0; i < deslocamento; i += 1) celulas.push(null)
  for (let dia = 1; dia <= diasNoMes; dia += 1) {
    celulas.push(`${mes}-${String(dia).padStart(2, '0')}`)
  }
  while (celulas.length % 7 !== 0) celulas.push(null)
  const semanas: (string | null)[][] = []
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7))
  return semanas
}

function mesSeguinte(mes: string, delta: number): string {
  const [ano, m] = mes.split('-').map(Number)
  const d = new Date(ano, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function Agenda(props: AgendaProps) {
  const confirmarAcao = useConfirmacao()
  const { eventos, resolvidos, tarefas, contratos, agendaPronta, agendaConfig, categoriasDesligadas, configLembretes, historicoEnvios, onRecarregar, onIrParaAba } = props
  const hoje = hojeISO()
  const [mes, setMes] = useState(mesAtualISO())
  const [diaSelecionado, setDiaSelecionado] = useState(hoje)
  const [filtroCategoria, setFiltroCategoria] = useState<'todas' | CategoriaEvento>('todas')
  const [filtroContrato, setFiltroContrato] = useState('')
  const [expandirId, setExpandirId] = useState<string | null>(null)
  const [mostrarResolvidos, setMostrarResolvidos] = useState(false)
  const [msgLocal, setMsgLocal] = useState('')
  const [erroLocal, setErroLocal] = useState('')
  const [adiando, setAdiando] = useState<{ id: string; data: string } | null>(null)

  // --- formulário de tarefa manual ---
  const [formTarefa, setFormTarefa] = useState({ titulo: '', descricao: '', data: hoje, categoria: 'tarefa' as CategoriaEvento, contrato_id: '' })
  const [editandoId, setEditandoId] = useState<number | null>(null)

  const filtrados = useMemo(() => {
    return eventos.filter((ev) => {
      if (filtroCategoria !== 'todas' && ev.categoria !== filtroCategoria) return false
      if (filtroContrato && String(ev.contratoId ?? '') !== filtroContrato) return false
      return true
    })
  }, [eventos, filtroCategoria, filtroContrato])

  const porData = useMemo(() => {
    const mapa = new Map<string, EventoAgenda[]>()
    for (const ev of filtrados) {
      const lista = mapa.get(ev.data) ?? []
      lista.push(ev)
      mapa.set(ev.data, lista)
    }
    return mapa
  }, [filtrados])

  const deHoje = filtrados.filter((ev) => ev.data === hoje)
  const atrasadas = filtrados.filter((ev) => ev.data < hoje && ev.categoria !== 'chamado')
  const proximos7 = filtrados.filter((ev) => ev.data > hoje && ev.data <= somarDias(hoje, 7))
  const doDiaSelecionado = porData.get(diaSelecionado) ?? []

  function limpar() { setMsgLocal(''); setErroLocal('') }

  // --- ações sobre eventos automáticos ---
  async function marcarEstado(chave: string, estado: 'feito' | 'ignorado' | 'adiado', adiadoPara?: string) {
    if (!agendaPronta) return setErroLocal('Rode a migration 0007 no Supabase para usar concluir/ignorar/adiar.')
    limpar()
    const { error } = await supabase.from('agenda_conclusoes').upsert(
      { chave, estado, adiado_para: adiadoPara ?? null, updated_at: new Date().toISOString() },
      { onConflict: 'chave' },
    )
    if (error) return setErroLocal('Não consegui registrar. Tente de novo.')
    await registrarAuditoria('agenda_estado', 'agenda_conclusoes', undefined, `${estado}: ${chave}`)
    setAdiando(null)
    setMsgLocal(estado === 'feito' ? 'Marcado como feito.' : estado === 'ignorado' ? 'Ignorado — não aparece mais nas pendentes.' : `Adiado para ${formatarData(adiadoPara ?? '')}.`)
    onRecarregar()
  }

  async function desfazerEstado(chave: string) {
    limpar()
    const { error } = await supabase.from('agenda_conclusoes').delete().eq('chave', chave)
    if (error) return setErroLocal('Não consegui desfazer. Tente de novo.')
    setMsgLocal('Voltou para as pendentes.')
    onRecarregar()
  }

  // --- WhatsApp semi-automático (sem API): mensagem pronta + registro ---
  function mensagemDoEvento(ev: EventoAgenda): string {
    return montarMensagemWhatsApp({
      inquilino: ev.inquilinoNome ?? '',
      imovel: ev.imovelTitulo ?? 'Imóvel',
      valorTotal: ev.valorTotal ?? 0,
      vencimento: ev.vencimento ?? ev.data,
      pix: ev.pix ?? [],
      codigoPortal: ev.codigoPortal,
      modeloCorpo: String(configLembretes?.corpo ?? ''),
      assinatura: String(configLembretes?.assinatura ?? ''),
    })
  }

  async function copiarMensagemWhatsApp(ev: EventoAgenda) {
    limpar()
    const ok = await copiarParaAreaTransferencia(mensagemDoEvento(ev))
    if (ok) setMsgLocal(`Mensagem copiada. Cole no WhatsApp de ${ev.inquilinoNome ?? 'da inquilina'} e envie.`)
    else setErroLocal('Não consegui copiar. Copie o texto manualmente.')
  }

  async function registrarWhatsApp(ev: EventoAgenda) {
    if (!ev.vinculo || !ev.contratoId || !ev.momento) return
    limpar()
    const erro = await registrarEnvioWhatsApp({
      cobrancaId: ev.vinculo.id,
      contratoId: ev.contratoId,
      destinatario: ev.inquilinoNome ?? '',
      momento: ev.momento,
    })
    if (erro) return setErroLocal(erro)
    setMsgLocal(`Envio pelo WhatsApp registrado (${ROTULO_MOMENTO[ev.momento]}). O e-mail automático não vai duplicar este lembrete.`)
    onRecarregar()
  }

  // --- tarefas manuais ---
  async function salvarTarefa(e: FormEvent) {
    e.preventDefault()
    if (!agendaPronta) return setErroLocal('Rode a migration 0007 no Supabase para criar tarefas.')
    if (!formTarefa.titulo.trim()) return setErroLocal('Escreva um título para a tarefa.')
    limpar()
    const payload = {
      titulo: formTarefa.titulo.trim(),
      descricao: formTarefa.descricao.trim() || null,
      data: formTarefa.data,
      categoria: formTarefa.categoria,
      contrato_id: formTarefa.contrato_id ? Number(formTarefa.contrato_id) : null,
      updated_at: new Date().toISOString(),
    }
    const { error } = editandoId
      ? await supabase.from('tarefas_agenda').update(payload).eq('id', editandoId)
      : await supabase.from('tarefas_agenda').insert({ ...payload, criada_por: props.perfil.id })
    if (error) return setErroLocal('Não consegui salvar a tarefa. Tente de novo.')
    await registrarAuditoria(editandoId ? 'editar' : 'criar', 'tarefas_agenda', editandoId ?? undefined, formTarefa.titulo.trim())
    setFormTarefa({ titulo: '', descricao: '', data: hoje, categoria: 'tarefa', contrato_id: '' })
    setEditandoId(null)
    setMsgLocal(editandoId ? 'Tarefa atualizada.' : 'Tarefa criada na agenda.')
    onRecarregar()
  }

  function editarTarefa(tarefa: Row) {
    setEditandoId(Number(tarefa.id))
    setFormTarefa({
      titulo: String(tarefa.titulo ?? ''),
      descricao: String(tarefa.descricao ?? ''),
      data: String(tarefa.data ?? '').slice(0, 10),
      categoria: (String(tarefa.categoria ?? 'tarefa') as CategoriaEvento),
      contrato_id: tarefa.contrato_id ? String(tarefa.contrato_id) : '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function excluirTarefa(id: number, titulo: string) {
    if (!await confirmarAcao(`Excluir a tarefa "${titulo}"?`)) return
    limpar()
    const { error } = await supabase.from('tarefas_agenda').delete().eq('id', id)
    if (error) return setErroLocal('Não consegui excluir a tarefa.')
    await registrarAuditoria('excluir', 'tarefas_agenda', id, titulo)
    setMsgLocal('Tarefa excluída.')
    onRecarregar()
  }

  async function concluirTarefa(id: number, concluida: boolean) {
    limpar()
    const { error } = await supabase.from('tarefas_agenda').update({ concluida, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) return setErroLocal('Não consegui atualizar a tarefa.')
    setMsgLocal(concluida ? 'Tarefa concluída.' : 'Tarefa voltou para as pendentes.')
    onRecarregar()
  }

  async function adiarTarefa(id: number, novaData: string) {
    limpar()
    const { error } = await supabase.from('tarefas_agenda').update({ data: novaData, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) return setErroLocal('Não consegui adiar a tarefa.')
    setAdiando(null)
    setMsgLocal(`Tarefa adiada para ${formatarData(novaData)}.`)
    onRecarregar()
  }

  // --- interruptores de categoria ---
  async function alternarCategoria(categoria: CategoriaEvento, desligar: boolean) {
    if (!agendaPronta) return setErroLocal('Rode a migration 0007 no Supabase para ligar/desligar categorias.')
    limpar()
    const novas = desligar
      ? [...categoriasDesligadas, categoria]
      : categoriasDesligadas.filter((c) => c !== categoria)
    const { error } = agendaConfig?.id
      ? await supabase.from('agenda_config').update({ categorias_desligadas: novas, updated_at: new Date().toISOString() }).eq('id', Number(agendaConfig.id))
      : await supabase.from('agenda_config').insert({ categorias_desligadas: novas })
    if (error) return setErroLocal('Não consegui salvar. Tente de novo.')
    setMsgLocal(desligar ? `Avisos de "${ROTULO_CATEGORIA[categoria]}" desligados — não aparecem mais na agenda.` : `Avisos de "${ROTULO_CATEGORIA[categoria]}" ligados de novo.`)
    onRecarregar()
  }

  function CartaoEvento({ ev }: { ev: EventoAgenda }) {
    const expandido = expandirId === ev.id
    const ehManual = ev.origem === 'manual'
    const idManual = ehManual ? Number(ev.id.replace('manual-', '')) : null
    const tarefa = idManual ? tarefas.find((t) => Number(t.id) === idManual) : undefined
    // WhatsApp: só cobrança/lembrete, com momento e cobrança vinculada.
    const ehWhats = (ev.categoria === 'cobranca' || ev.categoria === 'lembrete') && Boolean(ev.momento) && Boolean(ev.vinculo)
    const envioJaRegistrado = ehWhats && ev.vinculo && ev.momento
      ? jaEnviado(historicoEnvios, ev.vinculo.id, ev.momento)
      : undefined
    return (
      <article className={`agenda-evento prioridade-${ev.prioridade}`}>
        <button
          type="button"
          className="agenda-evento-topo"
          onClick={() => setExpandirId(expandido ? null : ev.id)}
          aria-expanded={expandido}
        >
          <span className="agenda-evento-data">{formatarData(ev.data)}</span>
          <span className="agenda-evento-titulo">{ev.titulo}</span>
          <span className="badge">{ROTULO_CATEGORIA[ev.categoria]}</span>
          <span className="badge badge-prioridade">{ROTULO_PRIORIDADE[ev.prioridade]}</span>
          <span className="badge badge-origem">{ehManual ? 'Manual' : 'Automático'}</span>
        </button>
        {expandido && (
          <div className="agenda-evento-detalhe">
            {(ev.imovelTitulo || ev.inquilinoNome) && (
              <p className="muted">{[ev.imovelTitulo, ev.inquilinoNome].filter(Boolean).join(' • ')}</p>
            )}
            {ev.detalhes && <p>{ev.detalhes}</p>}
            {ev.passos.length > 0 && (
              <>
                <p><strong>O que fazer:</strong></p>
                <ol className="agenda-passos">
                  {ev.passos.map((passo, i) => <li key={i}>{passo}</li>)}
                </ol>
              </>
            )}
            {ehWhats && (
              <div className="agenda-whatsapp">
                <p><strong>WhatsApp (sem API — você envia):</strong></p>
                <pre className="whatsapp-preview">{mensagemDoEvento(ev)}</pre>
                {envioJaRegistrado ? (
                  <p className="muted">
                    Já enviado por {String(envioJaRegistrado.canal ?? 'email') === 'whatsapp' ? 'WhatsApp' : 'e-mail'} em {formatarDataHora(envioJaRegistrado.created_at)} ({ev.momento ? ROTULO_MOMENTO[ev.momento] : ''}).
                    Para mandar de novo, copie a mensagem acima.
                  </p>
                ) : null}
                <div className="acao-linha">
                  <button type="button" className="btn-sm btn-gold" onClick={() => void copiarMensagemWhatsApp(ev)}>Copiar mensagem do WhatsApp</button>
                  {!envioJaRegistrado && (
                    <button type="button" className="btn-sm" onClick={() => void registrarWhatsApp(ev)}>Registrar envio pelo WhatsApp</button>
                  )}
                </div>
              </div>
            )}
            <div className="acao-linha">
              {ehManual && tarefa ? (
                <>
                  <button type="button" className="btn-sm btn-gold" onClick={() => void concluirTarefa(Number(tarefa.id), true)}>Marcar como feito</button>
                  <button type="button" className="btn-sm" onClick={() => editarTarefa(tarefa)}>Editar</button>
                  <button type="button" className="btn-sm btn-danger" onClick={() => void excluirTarefa(Number(tarefa.id), String(tarefa.titulo))}>Excluir</button>
                </>
              ) : ev.categoria === 'chamado' ? (
                <span className="muted">Atualize data e status na aba Chamados; a Agenda acompanha automaticamente.</span>
              ) : (
                <>
                  <button type="button" className="btn-sm btn-gold" disabled={!agendaPronta} onClick={() => void marcarEstado(ev.id, 'feito')}>Marcar como feito</button>
                  <button type="button" className="btn-sm" disabled={!agendaPronta} onClick={() => void marcarEstado(ev.id, 'ignorado')}>Ignorar</button>
                </>
              )}
              {ev.aba && <button type="button" className="btn-sm" onClick={() => onIrParaAba(ev.aba!)}>Abrir em {ev.aba}</button>}
            </div>
            {ev.categoria === 'chamado' ? null : adiando?.id === ev.id ? (
              <p className="acao-linha mt-8">
                <label>Nova data <input type="date" value={adiando.data} onChange={(e) => setAdiando({ id: ev.id, data: e.target.value })} /></label>
                <button
                  type="button"
                  className="btn-sm btn-primary"
                  onClick={() => {
                    if (ehManual && idManual) void adiarTarefa(idManual, adiando.data)
                    else void marcarEstado(ev.id, 'adiado', adiando.data)
                  }}
                >
                  Confirmar adiamento
                </button>
                <button type="button" className="btn-sm" onClick={() => setAdiando(null)}>Cancelar</button>
              </p>
            ) : (
              <p className="mt-8">
                <button type="button" className="btn-sm" disabled={!agendaPronta} onClick={() => setAdiando({ id: ev.id, data: somarDias(ev.data, 1) })}>Adiar…</button>
              </p>
            )}
          </div>
        )}
      </article>
    )
  }

  return (
    <div>
      <div className="page-head"><h2 className="page-title">Agenda</h2><div className="add-actions"><button type="button" className="btn-add" onClick={() => window.setTimeout(() => document.getElementById('form-tarefa')?.scrollIntoView({ behavior: 'smooth' }), 60)}>+ Nova tarefa</button></div></div>
      {!agendaPronta && (
        <p className="erro-box">A agenda mostra os eventos automáticos, mas concluir, ignorar, adiar e criar tarefas precisam da migration 0007 no Supabase (arquivo supabase/migrations/0007_agenda.sql — rode no SQL Editor).</p>
      )}
      {msgLocal && <p className="msg">{msgLocal}</p>}
      {erroLocal && <p className="erro-box">{erroLocal}</p>}

      <p className="muted">
        Tudo que você precisa fazer, dia a dia, com a instrução do que fazer. Toque num item para ver os detalhes.
        {' '}Hoje: <strong>{deHoje.length}</strong> • Atrasadas: <strong>{atrasadas.length}</strong> • Próximos 7 dias: <strong>{proximos7.length}</strong>
      </p>

      <div className="filtros">
        <label>Categoria
          <select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value as 'todas' | CategoriaEvento)}>
            <option value="todas">Todas</option>
            {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
          </select>
        </label>
        <label>Contrato
          <select value={filtroContrato} onChange={(e) => setFiltroContrato(e.target.value)}>
            <option value="">Todos os contratos</option>
            {contratos.filter((c) => ehLocacao(c) && (String(c.status) === 'ativo' || String(c.status) === 'aguardando_chaves')).map((c) => (
              <option key={Number(c.id)} value={String(c.id)}>{String(c.inquilino_nome)} — {formatarReais(Number(c.aluguel ?? 0))}/mês</option>
            ))}
          </select>
        </label>
      </div>

      <section>
        <div className="agenda-mes-nav">
          <button type="button" className="btn-sm" onClick={() => setMes(mesSeguinte(mes, -1))}>‹ Mês anterior</button>
          <h3>{nomeMesCompetencia(mes)}</h3>
          <button type="button" className="btn-sm" onClick={() => { setMes(mesAtualISO()); setDiaSelecionado(hoje) }}>Hoje</button>
          <button type="button" className="btn-sm" onClick={() => setMes(mesSeguinte(mes, 1))}>Próximo mês ›</button>
        </div>
        <div className="agenda-calendario" role="grid" aria-label={`Calendário de ${nomeMesCompetencia(mes)}`}>
          <div className="agenda-calendario-semana">
            {DIAS_SEMANA.map((d) => <span key={d}>{d}</span>)}
          </div>
          {gradeMes(mes).map((semana, i) => (
            <div key={i} className="agenda-calendario-linha">
              {semana.map((dia, j) => {
                if (!dia) return <span key={j} className="agenda-dia vazio" />
                const lista = porData.get(dia) ?? []
                const temUrgente = lista.some((ev) => ev.prioridade === 'urgente')
                const temAlta = lista.some((ev) => ev.prioridade === 'alta')
                return (
                  <button
                    key={dia}
                    type="button"
                    className={`agenda-dia${dia === hoje ? ' hoje' : ''}${dia === diaSelecionado ? ' selecionado' : ''}${temUrgente ? ' tem-urgente' : temAlta ? ' tem-alta' : ''}`}
                    onClick={() => setDiaSelecionado(dia)}
                    aria-label={`${formatarData(dia)}: ${lista.length} compromisso(s)`}
                  >
                    <span className="agenda-dia-numero">{Number(dia.slice(-2))}</span>
                    {lista.length > 0 && <span className="agenda-dia-pontos">{lista.slice(0, 3).map((ev) => <i key={ev.id} className={`ponto prioridade-${ev.prioridade}`} />)}{lista.length > 3 ? <em>+{lista.length - 3}</em> : null}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <h3 className="mt-16">{formatarData(diaSelecionado)}</h3>
        {doDiaSelecionado.length === 0
          ? <p className="muted">Nada marcado neste dia.</p>
          : doDiaSelecionado.map((ev) => <CartaoEvento key={ev.id} ev={ev} />)}
      </section>

      <section>
        <h3>Hoje</h3>
        {deHoje.length === 0
          ? <p className="muted">Nada para hoje. Bom sinal — ou cadastre o contrato e gere as cobranças para a agenda encher.</p>
          : deHoje.map((ev) => <CartaoEvento key={ev.id} ev={ev} />)}
      </section>

      <section>
        <h3>Atrasadas</h3>
        {atrasadas.length === 0
          ? <p className="muted">Nada atrasado.</p>
          : atrasadas.map((ev) => <CartaoEvento key={ev.id} ev={ev} />)}
      </section>

      <section>
        <h3>Próximos 7 dias</h3>
        {proximos7.length === 0
          ? <p className="muted">Nada nos próximos 7 dias.</p>
          : proximos7.map((ev) => <CartaoEvento key={ev.id} ev={ev} />)}
      </section>

      <section>
        <h3 id="form-tarefa">{editandoId ? 'Editar tarefa' : 'Nova tarefa'}</h3>
        <form onSubmit={salvarTarefa} className="form-grid form-narrow form-premium">
          <label>Título <input value={formTarefa.titulo} onChange={(e) => setFormTarefa({ ...formTarefa, titulo: e.target.value })} placeholder="Ex.: Ligar para o Claudio sobre o armário" /></label>
          <label>Data <input type="date" value={formTarefa.data} onChange={(e) => setFormTarefa({ ...formTarefa, data: e.target.value })} /></label>
          <label>Categoria
            <select value={formTarefa.categoria} onChange={(e) => setFormTarefa({ ...formTarefa, categoria: e.target.value as CategoriaEvento })}>
              {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
            </select>
          </label>
          <label>Contrato (opcional)
            <select value={formTarefa.contrato_id} onChange={(e) => setFormTarefa({ ...formTarefa, contrato_id: e.target.value })}>
              <option value="">Sem vínculo</option>
              {contratos.filter((c) => ehLocacao(c) && (String(c.status) === 'ativo' || String(c.status) === 'aguardando_chaves')).map((c) => (
                <option key={Number(c.id)} value={String(c.id)}>{String(c.inquilino_nome)}</option>
              ))}
            </select>
          </label>
          <label>Instrução / detalhes <textarea rows={3} value={formTarefa.descricao} onChange={(e) => setFormTarefa({ ...formTarefa, descricao: e.target.value })} placeholder="O que precisa ser feito, passo a passo (uma linha por passo)." /></label>
          <div className="acao-linha">
            <button type="submit" disabled={!agendaPronta}>{editandoId ? 'Salvar alterações' : 'Criar tarefa'}</button>
            {editandoId && <button type="button" onClick={() => { setEditandoId(null); setFormTarefa({ titulo: '', descricao: '', data: hoje, categoria: 'tarefa', contrato_id: '' }) }}>Cancelar edição</button>}
          </div>
        </form>
      </section>

      <section>
        <h3>O que aparece na agenda</h3>
        <p className="muted">Desligue uma categoria para esconder os avisos dela. Nada é apagado: é só não mostrar. Ligue de novo quando quiser.</p>
        {CATEGORIAS.filter((c) => c.valor !== 'tarefa').map((c) => {
          const desligada = categoriasDesligadas.includes(c.valor)
          return (
            <label key={c.valor} className="check mb-8">
              <input
                type="checkbox"
                checked={!desligada}
                disabled={!agendaPronta}
                onChange={(e) => void alternarCategoria(c.valor, !e.target.checked)}
              />
              <span><strong>{c.rotulo}</strong> — <span className="muted">{c.descricao}</span></span>
            </label>
          )
        })}
      </section>

      <section>
        <h3>Concluídas e ignoradas {mostrarResolvidos ? '' : `(${resolvidos.length})`}</h3>
        <p><button type="button" className="btn-sm" onClick={() => setMostrarResolvidos(!mostrarResolvidos)}>{mostrarResolvidos ? 'Esconder' : 'Ver concluídas e ignoradas'}</button></p>
        {mostrarResolvidos && (
          resolvidos.length === 0
            ? <p className="muted">Nada concluído ou ignorado ainda.</p>
            : resolvidos.map((ev) => {
              const idManual = ev.origem === 'manual' ? Number(ev.id.replace('manual-', '')) : null
              return (
                <article key={ev.id} className="agenda-evento resolvido">
                  <p className="m-0">
                    <span className="agenda-evento-data">{formatarData(ev.data)}</span>{' '}
                    <strong>{ev.titulo}</strong>{' '}
                    <span className="badge">{ROTULO_CATEGORIA[ev.categoria]}</span>{' '}
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => {
                        // Tarefa manual concluída vive em tarefas_agenda;
                        // evento automático, em agenda_conclusoes.
                        if (idManual) void concluirTarefa(idManual, false)
                        else void desfazerEstado(ev.id)
                      }}
                    >
                      Voltar para as pendentes
                    </button>
                  </p>
                </article>
              )
            })
        )}
      </section>
    </div>
  )
}
