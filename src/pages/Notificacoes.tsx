// Central de notificações da administração (Lucas e Alice).
// Página só da administração: o locador, o inquilino e o Portal nunca
// chegam aqui. É ligada ao menu pela aba "Notificações" no Admin.tsx
// (a aba só renderiza este componente; o selo de não lidas fica no
// botão da aba, no Admin.tsx).
// A notificação nasce sozinha por trigger em `chamados` (migration
// 0010): quando a inquilina abre um chamado, a notificação aparece
// aqui. A administração não é avisada do que ela mesma abriu.
import { useConfirmacao } from '../components/confirmacao'
import { useEffect, useState } from 'react'
import { registrarAuditoria } from '../lib/auditoria'
import { formatarDataHora } from '../lib/formatar'
import {
  listarNotificacoes,
  contarNaoLidas,
  marcarComoLida,
  marcarTodasComoLidas,
  excluirNotificacao,
  listarConfigNotificacoes,
  salvarConfigNotificacao,
  erroNotificacaoAmigavel,
  TIPOS_NOTIFICACAO,
  rotuloTipoNotificacao,
  rotuloTipoChamado,
  rotuloStatusChamado,
  type Notificacao,
  type ConfigNotificacao,
} from '../lib/notificacoes'

type FiltroLida = 'todas' | 'nao_lidas' | 'lidas'

export default function Notificacoes() {
  const confirmarAcao = useConfirmacao()
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([])
  const [config, setConfig] = useState<ConfigNotificacao[]>([])
  const [naoLidas, setNaoLidas] = useState(0)
  const [prontos, setProntos] = useState(true)
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  const [filtroTipo, setFiltroTipo] = useState('')
  const [filtroLida, setFiltroLida] = useState<FiltroLida>('todas')
  const [expandida, setExpandida] = useState<number | null>(null)

  function limparMensagens() { setMsg(''); setErro('') }

  async function carregar() {
    try {
      const [lista, cfg, total] = await Promise.all([
        listarNotificacoes(),
        listarConfigNotificacoes(),
        contarNaoLidas(),
      ])
      setNotificacoes(lista)
      setConfig(cfg)
      setNaoLidas(total)
      setProntos(true)
    } catch (err) {
      setNotificacoes([])
      setConfig([])
      setProntos(false)
      setErro(erroNotificacaoAmigavel(err))
    }
  }

  useEffect(() => {
    void (async () => { await carregar(); setCarregando(false) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtradas = notificacoes.filter(
    (n) => (!filtroTipo || n.tipo === filtroTipo)
      && (filtroLida === 'todas' || (filtroLida === 'nao_lidas' ? !n.lida : n.lida)),
  )

  function configAtiva(tipo: string): boolean {
    const linha = config.find((c) => c.tipo === tipo)
    return linha ? linha.ativo : true // sem linha na tabela = ligado
  }

  async function abrirNotificacao(n: Notificacao) {
    if (expandida === n.id) {
      setExpandida(null)
      return
    }
    setExpandida(n.id)
    if (!n.lida) {
      try {
        await marcarComoLida(n.id)
        setNotificacoes((atual) => atual.map((x) => (x.id === n.id ? { ...x, lida: true } : x)))
        setNaoLidas((total) => Math.max(0, total - 1))
      } catch {
        // Se falhar, a notificação só continua como não lida.
      }
    }
  }

  async function marcarTodas(e: React.MouseEvent) {
    e.preventDefault()
    limparMensagens()
    try {
      await marcarTodasComoLidas()
      setNotificacoes((atual) => atual.map((x) => ({ ...x, lida: true })))
      setNaoLidas(0)
      setMsg('Todas marcadas como lidas.')
    } catch (err) {
      setErro(erroNotificacaoAmigavel(err))
    }
  }

  async function excluirClick(n: Notificacao) {
    if (!await confirmarAcao(`Excluir esta notificação ("${n.titulo}")? Essa ação não pode ser desfeita.`)) return
    limparMensagens()
    try {
      await excluirNotificacao(n.id)
      await registrarAuditoria('excluir', 'notificacoes', n.id, n.titulo)
      setMsg('Notificação excluída.')
      setNotificacoes((atual) => atual.filter((x) => x.id !== n.id))
      if (!n.lida) setNaoLidas((total) => Math.max(0, total - 1))
    } catch (err) {
      setErro(erroNotificacaoAmigavel(err))
    }
  }

  async function alternarConfig(tipo: string, rotulo: string, novoValor: boolean) {
    limparMensagens()
    try {
      await salvarConfigNotificacao(tipo, novoValor)
      await registrarAuditoria('configurar', 'config_notificacoes', undefined, `${rotulo}: ${novoValor ? 'ligado' : 'desligado'}`)
      setConfig((atual) => {
        const existe = atual.some((c) => c.tipo === tipo)
        if (existe) return atual.map((c) => (c.tipo === tipo ? { ...c, ativo: novoValor } : c))
        return [...atual, { tipo, ativo: novoValor, descricao: '' }]
      })
      setMsg(novoValor ? `"${rotulo}" ligado — novos avisos desse tipo vão aparecer aqui.` : `"${rotulo}" desligado — não vão mais chegar avisos desse tipo.`)
    } catch (err) {
      setErro(erroNotificacaoAmigavel(err))
    }
  }

  if (carregando) return <p className="carregando">Carregando suas notificações…</p>

  return (
    <section>
      <h2 className="page-title">Notificações {naoLidas > 0 && <span className="badge">{naoLidas} não lida(s)</span>}</h2>
      <p className="muted">Quando chega um novo chamado, o aviso aparece aqui — você não precisa ficar abrindo a aba de Chamados para descobrir. Só você (administração) vê estas notificações. Nem o proprietário, nem a inquilina, nem o Portal veem nada daqui.</p>
      {!prontos && (
        <p className="erro-box">As notificações ainda não foram criadas no banco — rode a migration 0010 no Supabase (SQL Editor). Enquanto isso, nada aqui pode ser carregado.</p>
      )}
      {msg && <p className="msg">{msg}</p>}
      {erro && <p className="erro-box">{erro}</p>}

      <h3>Avisos</h3>
      <div className="acao-linha">
        <label>Tipo
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
            <option value="">Todos os tipos</option>
            {TIPOS_NOTIFICACAO.map((t) => <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>)}
          </select>
        </label>
        <label>Leitura
          <select value={filtroLida} onChange={(e) => setFiltroLida(e.target.value as FiltroLida)}>
            <option value="todas">Todas</option>
            <option value="nao_lidas">Só não lidas</option>
            <option value="lidas">Só lidas</option>
          </select>
        </label>
        <button className="btn-sm" disabled={naoLidas === 0} onClick={(e) => void marcarTodas(e)}>Marcar todas como lidas</button>
      </div>

      {filtradas.length === 0 ? (
        <p className="muted">
          {notificacoes.length === 0
            ? 'Nenhuma notificação ainda. Quando a inquilina abrir um chamado, o aviso aparece aqui.'
            : 'Nenhuma notificação neste filtro.'}
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {filtradas.map((n) => (
            <div key={n.id} className="painel" style={!n.lida ? { borderLeft: '4px solid var(--gold)' } : undefined}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <button
                  type="button"
                  onClick={() => void abrirNotificacao(n)}
                  style={{ all: 'unset', cursor: 'pointer', flex: 1, textAlign: 'left' }}
                  title="Clique para ver os detalhes"
                >
                  <strong>{!n.lida ? '● ' : ''}{n.titulo}</strong>
                  <span className="muted"> — {rotuloTipoNotificacao(n.tipo)} — {formatarDataHora(n.created_at)}</span>
                  <p style={{ margin: '4px 0 0' }}>{n.mensagem}</p>
                </button>
                <button className="btn-sm btn-danger" onClick={() => void excluirClick(n)}>Excluir</button>
              </div>
              {expandida === n.id && (
                <div style={{ marginTop: 8, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <p><strong>Imóvel:</strong> {n.contrato?.imoveis?.titulo ?? '—'}</p>
                  <p><strong>Inquilino(a):</strong> {n.contrato?.inquilino_nome ?? '—'}</p>
                  {n.chamado && (
                    <>
                      <p><strong>Protocolo:</strong> {n.chamado.protocolo}</p>
                      <p><strong>Tipo do chamado:</strong> {rotuloTipoChamado(n.chamado.tipo)}</p>
                      <p><strong>Assunto:</strong> {n.chamado.titulo}</p>
                      <p><strong>Situação agora:</strong> {rotuloStatusChamado(n.chamado.status)}</p>
                    </>
                  )}
                  <p className="muted">Para responder, vá na aba Chamados e procure pelo protocolo.</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <h3>Controle — o que gera aviso</h3>
      <p className="muted">Ligue ou desligue cada tipo de aviso. Desligado, os avisos desse tipo param de chegar (o chamado continua sendo criado normalmente, só não aparece aqui).</p>
      {TIPOS_NOTIFICACAO.map((t) => (
        <label key={t.tipo} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
          <input
            type="checkbox"
            checked={configAtiva(t.tipo)}
            disabled={!prontos}
            onChange={(e) => void alternarConfig(t.tipo, t.rotulo, e.target.checked)}
          />
          <span>
            <strong>{t.rotulo}</strong>
            <br />
            <span className="muted">{t.descricao}</span>
          </span>
        </label>
      ))}
    </section>
  )
}
