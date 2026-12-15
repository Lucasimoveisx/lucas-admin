// Agenda de contatos da administração (Lucas e Alice).
// NÃO confundir com a aba "Agenda": aquela é o calendário de tarefas
// e eventos; esta é a agenda de CONTATOS — telefones e horários da
// operação (condomínio, síndico, portaria, zelador, administração).
// Página só da administração: o locador, o inquilino e o Portal nunca
// chegam aqui. É ligada ao menu pela aba "Contatos" no Admin.tsx (a
// aba só renderiza este componente).
// O contato pode estar ligado a um imóvel ou contrato — aí o endereço
// já vem preenchido dele — ou ser avulso, sem vínculo nenhum. O
// preenchimento é só uma ajuda: depois de preencher, o usuário pode
// mudar o endereço (ou o nome) à vontade.
import { useConfirmacao } from '../components/confirmacao'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { registrarAuditoria } from '../lib/auditoria'
import {
  listarContatos,
  criarContato,
  atualizarContato,
  excluirContato,
  erroContatoAmigavel,
  rotuloTipoContato,
  TIPOS_CONTATO,
  type AgendaContato,
  type NovoContato,
  type TipoContato,
} from '../lib/agendaContatos'

type Row = Record<string, unknown>

function montarEndereco(imovel: Row): string {
  const partes = [
    String(imovel.endereco ?? '').trim(),
    String(imovel.bairro ?? '').trim(),
    String(imovel.cidade ?? '').trim(),
  ].filter(Boolean)
  return partes.join(' — ')
}

export default function AgendaContatos() {
  const confirmarAcao = useConfirmacao()
  const [imoveis, setImoveis] = useState<Row[]>([])
  const [contratos, setContratos] = useState<Row[]>([])
  const [contatos, setContatos] = useState<AgendaContato[]>([])
  const [prontos, setProntos] = useState(true)
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  // Formulário: cadastrar ou editar um contato.
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formNome, setFormNome] = useState('')
  const [formTipo, setFormTipo] = useState<TipoContato>('condominio')
  const [formTelefone, setFormTelefone] = useState('')
  const [formTelefone2, setFormTelefone2] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formEndereco, setFormEndereco] = useState('')
  const [formHorarios, setFormHorarios] = useState('')
  const [formObservacao, setFormObservacao] = useState('')
  const [formImovelId, setFormImovelId] = useState('')
  const [formContratoId, setFormContratoId] = useState('')
  const [enderecoPreenchido, setEnderecoPreenchido] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Lista: busca e filtro.
  const [busca, setBusca] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')
  const [expandido, setExpandido] = useState<number | null>(null)

  function limparMensagens() { setMsg(''); setErro('') }

  function limparFormulario() {
    setEditandoId(null)
    setFormNome('')
    setFormTipo('condominio')
    setFormTelefone('')
    setFormTelefone2('')
    setFormEmail('')
    setFormEndereco('')
    setFormHorarios('')
    setFormObservacao('')
    setFormImovelId('')
    setFormContratoId('')
    setEnderecoPreenchido(false)
  }

  async function carregar() {
    const [i, c] = await Promise.all([
      supabase.from('imoveis').select('id,titulo,endereco,bairro,cidade').order('titulo'),
      supabase.from('contratos').select('*, imoveis(titulo,endereco,bairro,cidade)').order('id'),
    ])
    setImoveis((i.data ?? []) as Row[])
    setContratos((c.data ?? []) as Row[])
    try {
      setContatos(await listarContatos())
      setProntos(true)
    } catch (err) {
      setContatos([])
      setProntos(false)
      setErro(erroContatoAmigavel(err))
    }
  }

  useEffect(() => {
    void (async () => { await carregar(); setCarregando(false) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ao escolher um imóvel, o endereço vem preenchido dele e o nome
  // sugere o nome do imóvel (só se o nome estiver vazio). O usuário
  // pode mudar os dois depois — é só uma ajuda, não uma trava.
  function escolherImovel(id: string) {
    setFormImovelId(id)
    setFormContratoId('')
    if (!id) return
    const imovel = imoveis.find((i) => String(i.id) === id)
    if (!imovel) return
    setFormEndereco(montarEndereco(imovel))
    setEnderecoPreenchido(true)
    if (!formNome.trim()) setFormNome(String(imovel.titulo ?? ''))
  }

  // Ao escolher um contrato, o endereço vem do imóvel dele (e o
  // imóvel fica vinculado junto). Mesma regra: ajuda, não trava.
  function escolherContrato(id: string) {
    setFormContratoId(id)
    if (!id) return
    const contrato = contratos.find((c) => String(c.id) === id)
    if (!contrato) return
    const imovel = contrato.imoveis as Row | null | undefined
    if (contrato.imovel_id != null) setFormImovelId(String(contrato.imovel_id))
    if (imovel) {
      setFormEndereco(montarEndereco(imovel))
      setEnderecoPreenchido(true)
      if (!formNome.trim()) setFormNome(String(imovel.titulo ?? ''))
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    limparMensagens()
    if (!formNome.trim()) return setErro('Informe o nome (do condomínio ou da pessoa).')
    const dados: NovoContato = {
      nome: formNome,
      tipo: formTipo,
      telefone: formTelefone,
      telefone2: formTelefone2,
      email: formEmail,
      endereco: formEndereco,
      horarios: formHorarios,
      imovel_id: formImovelId ? Number(formImovelId) : null,
      contrato_id: formContratoId ? Number(formContratoId) : null,
      observacao: formObservacao,
    }
    setSalvando(true)
    try {
      if (editandoId === null) {
        const criado = await criarContato(dados)
        await registrarAuditoria('criar', 'agenda_contatos', criado.id, `${criado.nome} — ${rotuloTipoContato(criado.tipo)}`)
        setContatos((atual) => [...atual, criado].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')))
        setMsg(`Contato "${criado.nome}" guardado.`)
      } else {
        const atualizado = await atualizarContato(editandoId, dados)
        await registrarAuditoria('editar', 'agenda_contatos', atualizado.id, `${atualizado.nome} — ${rotuloTipoContato(atualizado.tipo)}`)
        setContatos((atual) => atual.map((c) => (c.id === atualizado.id ? atualizado : c)))
        setMsg(`Contato "${atualizado.nome}" atualizado.`)
      }
      limparFormulario()
    } catch (err) {
      setErro(erroContatoAmigavel(err))
    } finally {
      setSalvando(false)
    }
  }

  function editar(c: AgendaContato) {
    limparMensagens()
    setEditandoId(c.id)
    setFormNome(c.nome)
    setFormTipo(c.tipo)
    setFormTelefone(c.telefone)
    setFormTelefone2(c.telefone2 ?? '')
    setFormEmail(c.email ?? '')
    setFormEndereco(c.endereco)
    setFormHorarios(c.horarios ?? '')
    setFormObservacao(c.observacao ?? '')
    setFormImovelId(c.imovel_id ? String(c.imovel_id) : '')
    setFormContratoId(c.contrato_id ? String(c.contrato_id) : '')
    setEnderecoPreenchido(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function excluirClick(c: AgendaContato) {
    if (!await confirmarAcao(`Excluir o contato "${c.nome}" (${rotuloTipoContato(c.tipo)})? Essa ação não pode ser desfeita.`)) return
    limparMensagens()
    try {
      await excluirContato(c.id)
      await registrarAuditoria('excluir', 'agenda_contatos', c.id, `${c.nome} — ${rotuloTipoContato(c.tipo)}`)
      setContatos((atual) => atual.filter((x) => x.id !== c.id))
      if (editandoId === c.id) limparFormulario()
      setMsg(`Contato "${c.nome}" excluído.`)
    } catch (err) {
      setErro(erroContatoAmigavel(err))
    }
  }

  const buscaNormalizada = busca.trim().toLowerCase()
  const filtrados = contatos.filter(
    (c) => (!filtroTipo || c.tipo === filtroTipo)
      && (!buscaNormalizada
        || c.nome.toLowerCase().includes(buscaNormalizada)
        || c.telefone.toLowerCase().includes(buscaNormalizada)
        || (c.telefone2 ?? '').toLowerCase().includes(buscaNormalizada)),
  )

  function telefoneHref(telefone: string): string {
    return `tel:${telefone.replace(/\D/g, '')}`
  }

  if (carregando) return <p className="carregando">Carregando sua agenda de contatos…</p>

  return (
    <section>
      <div className="page-head"><h2 className="page-title">Contatos</h2><div className="add-actions"><button type="button" className="btn-add" onClick={() => { limparFormulario(); window.setTimeout(() => document.getElementById('form-contato')?.scrollIntoView({ behavior: 'smooth' }), 60) }}>+ Novo contato</button><button type="button" className="btn-add btn-add-sec" onClick={() => { limparFormulario(); setFormTipo('condominio'); window.setTimeout(() => document.getElementById('form-contato')?.scrollIntoView({ behavior: 'smooth' }), 60) }}>+ Novo condomínio</button></div></div>
      <p className="muted">A agenda de telefones da operação: condomínio, síndico, portaria, zelador e administração, com horários. Não confundir com a aba Agenda — aquela é o calendário de tarefas; esta é a agenda de contatos. Só você (administração) vê estes contatos. Nem o proprietário, nem a inquilina, nem o Portal veem nada daqui.</p>
      {!prontos && (
        <p className="erro-box">A agenda de contatos ainda não foi criada no banco — rode a migration 0011 no Supabase (SQL Editor). Enquanto isso, nada aqui pode ser guardado.</p>
      )}
      {msg && <p className="msg">{msg}</p>}
      {erro && <p className="erro-box">{erro}</p>}

      <h3 id="form-contato">{editandoId === null ? 'Cadastrar contato' : 'Editar contato'}</h3>
      <form onSubmit={(e) => void salvar(e)} className="form-premium">
        <div className="acao-linha">
          <label>Imóvel (opcional)
            <select value={formImovelId} onChange={(e) => escolherImovel(e.target.value)}>
              <option value="">Sem imóvel — contato avulso</option>
              {imoveis.map((i) => <option key={Number(i.id)} value={String(i.id)}>{String(i.titulo)}</option>)}
            </select>
          </label>
          <label>Contrato (opcional)
            <select value={formContratoId} onChange={(e) => escolherContrato(e.target.value)}>
              <option value="">Sem contrato — contato avulso</option>
              {contratos.map((c) => (
                <option key={Number(c.id)} value={String(c.id)}>
                  Contrato {String(c.id)} — {String((c.imoveis as Row | null)?.titulo ?? '')} — {String(c.inquilino_nome)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted">Escolhendo um imóvel ou contrato, o endereço já vem preenchido dele (e o nome sugere o do imóvel). Dá para cadastrar sem escolher nenhum dos dois — é só deixar "contato avulso".</p>
        <div className="acao-linha">
          <label>Nome *
            <input required placeholder="Ex.: Residencial Algodoeiro — Portaria" value={formNome} onChange={(e) => setFormNome(e.target.value)} />
          </label>
          <label>Tipo
            <select value={formTipo} onChange={(e) => setFormTipo(e.target.value as TipoContato)}>
              {TIPOS_CONTATO.map((t) => <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>)}
            </select>
          </label>
          <label>Telefone
            <input placeholder="(11) 90000-0000" value={formTelefone} onChange={(e) => setFormTelefone(e.target.value)} />
          </label>
          <label>Telefone 2 (opcional)
            <input placeholder="Outro telefone" value={formTelefone2} onChange={(e) => setFormTelefone2(e.target.value)} />
          </label>
        </div>
        <div className="acao-linha">
          <label>E-mail (opcional)
            <input type="email" placeholder="contato@exemplo.com" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} />
          </label>
          <label>Horários
            <input placeholder="Ex.: seg–sex 8h–18h; portaria 24h" value={formHorarios} onChange={(e) => setFormHorarios(e.target.value)} />
          </label>
        </div>
        <label>Endereço
          <input placeholder="Rua, número, bairro e cidade" value={formEndereco} onChange={(e) => { setFormEndereco(e.target.value); setEnderecoPreenchido(false) }} />
        </label>
        {enderecoPreenchido && <p className="muted">Endereço preenchido do imóvel/contrato — você pode mudar aqui.</p>}
        <label>Observação (opcional)
          <input placeholder="Ex.: falar com o Sr. José; avisar antes de subir" value={formObservacao} onChange={(e) => setFormObservacao(e.target.value)} />
        </label>
        <div className="acao-linha">
          <button type="submit" className="btn-gold" disabled={!prontos || salvando}>
            {salvando ? 'Guardando…' : editandoId === null ? 'Guardar contato' : 'Salvar alterações'}
          </button>
          {editandoId !== null && <button type="button" className="btn-sm" onClick={limparFormulario}>Cancelar edição</button>}
        </div>
      </form>

      <h3>Seus contatos</h3>
      <div className="acao-linha">
        <label>Buscar
          <input placeholder="Nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <label>Tipo
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
            <option value="">Todos os tipos</option>
            {TIPOS_CONTATO.map((t) => <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>)}
          </select>
        </label>
      </div>

      {filtrados.length === 0 ? (
        <p className="muted">
          {contatos.length === 0
            ? 'Nenhum contato guardado ainda. Cadastre o primeiro no formulário acima.'
            : 'Nenhum contato neste filtro.'}
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {filtrados.map((c) => (
            <div key={c.id} className="painel">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <button
                  type="button"
                  onClick={() => setExpandido(expandido === c.id ? null : c.id)}
                  style={{ all: 'unset', cursor: 'pointer', flex: 1, textAlign: 'left' }}
                  title="Clique para ver os detalhes"
                >
                  <strong>{c.nome}</strong>
                  <span className="muted"> — {rotuloTipoContato(c.tipo)}</span>
                  <p style={{ margin: '4px 0 0' }}>
                    {c.telefone ? <a href={telefoneHref(c.telefone)}>{c.telefone}</a> : 'Sem telefone'}
                    {c.horarios ? ` — ${c.horarios}` : ''}
                  </p>
                </button>
                <button className="btn-sm" onClick={() => editar(c)}>Editar</button>
                <button className="btn-sm btn-danger" onClick={() => void excluirClick(c)}>Excluir</button>
              </div>
              {expandido === c.id && (
                <div style={{ marginTop: 8, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <p><strong>Telefone:</strong> {c.telefone ? <a href={telefoneHref(c.telefone)}>{c.telefone}</a> : '—'}</p>
                  {c.telefone2 && <p><strong>Telefone 2:</strong> <a href={telefoneHref(c.telefone2)}>{c.telefone2}</a></p>}
                  {c.email && <p><strong>E-mail:</strong> <a href={`mailto:${c.email}`}>{c.email}</a></p>}
                  <p><strong>Endereço:</strong> {c.endereco || '—'}</p>
                  {c.horarios && <p><strong>Horários:</strong> {c.horarios}</p>}
                  <p><strong>Imóvel:</strong> {c.imovel?.titulo ?? '—'}</p>
                  <p><strong>Contrato:</strong> {c.contrato ? `Contrato ${c.contrato_id} — ${c.contrato.inquilino_nome} (${c.contrato.imoveis?.titulo ?? ''})` : 'Avulso — sem contrato'}</p>
                  {c.observacao && <p><strong>Observação:</strong> {c.observacao}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
