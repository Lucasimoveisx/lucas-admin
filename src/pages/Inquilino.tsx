import { useEffect, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'
import { registrarAuditoria } from '../lib/auditoria'
import { qrCodePix } from '../lib/qrcode'
import { gerarCodigoConvite } from '../lib/convites'
import { formatarReais, formatarData, hojeISO } from '../lib/formatar'
import StatusBadge from '../components/StatusBadge'

// Área do inquilino (login): só o próprio contrato, cobranças com Pix e chamados.
export default function Inquilino({ perfil, onSair }: { perfil: Profile; onSair: () => void }) {
  const [contratos, setContratos] = useState<Record<string, unknown>[]>([])
  const [cobrancas, setCobrancas] = useState<Record<string, unknown>[]>([])
  const [chamados, setChamados] = useState<Record<string, unknown>[]>([])
  const [boletos, setBoletos] = useState<Record<string, unknown>[]>([])
  const [qr, setQr] = useState<Record<number, string>>({})
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  useEffect(() => {
    ;(async () => {
      const { data: ct } = await supabase.from('contratos').select('*, imoveis(titulo)').eq('inquilino_id', perfil.id)
      setContratos((ct ?? []) as Record<string, unknown>[])
      const ids = (ct ?? []).map((c) => c.id)
      if (ids.length) {
        const { data: co } = await supabase.from('cobrancas').select('*').in('contrato_id', ids)
        setCobrancas((co ?? []) as Record<string, unknown>[])
        const cobIds = (co ?? []).map((c) => c.id)
        if (cobIds.length) {
          const { data: bo } = await supabase.from('boletos').select('*').in('cobranca_id', cobIds).eq('status', 'ativo')
          setBoletos((bo ?? []) as Record<string, unknown>[])
        }
        const { data: ch } = await supabase.from('chamados').select('*').in('contrato_id', ids)
        setChamados((ch ?? []) as Record<string, unknown>[])
      }
    })()
  }, [perfil.id])

  async function mostrarQr(boleto: Record<string, unknown>) {
    if (typeof boleto.pix_copia_cola !== 'string') return
    const url = await qrCodePix(boleto.pix_copia_cola)
    setQr((q) => ({ ...q, [boleto.id as number]: url }))
  }

  // Abrir chamado no próprio contrato (a administração classifica depois).
  const [novoChamado, setNovoChamado] = useState({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '' })
  async function abrirChamado(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    setErro('')
    if (!novoChamado.contrato_id) return setErro('Escolha o contrato do chamado.')
    if (!novoChamado.titulo.trim() || !novoChamado.descricao.trim()) return setErro('Informe o título e a descrição do problema.')
    let protocolo = ''
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const candidato = `DM-${hojeISO().replaceAll('-', '')}-${gerarCodigoConvite(4)}`
      const { data } = await supabase.from('chamados').select('id').eq('protocolo', candidato).maybeSingle()
      if (!data) { protocolo = candidato; break }
    }
    if (!protocolo) return setErro('Não consegui gerar o protocolo. Tente de novo.')
    const { data: criado, error } = await supabase.from('chamados').insert({
      contrato_id: Number(novoChamado.contrato_id),
      protocolo,
      tipo: novoChamado.tipo,
      titulo: novoChamado.titulo.trim(),
      descricao: novoChamado.descricao.trim(),
      prioridade: 'media',
      status: 'aberto',
    }).select('id').single()
    if (error) return setErro('Não consegui abrir o chamado. Tente de novo.')
    await registrarAuditoria('criar', 'chamados', (criado as { id?: number } | null)?.id, `${protocolo} — ${novoChamado.titulo.trim()}`)
    setChamados((chs) => [...chs, { id: (criado as { id?: number } | null)?.id, protocolo, tipo: novoChamado.tipo, titulo: novoChamado.titulo.trim(), status: 'aberto' }])
    setMsg(`Chamado aberto! Protocolo ${protocolo}. A administração vai responder por aqui.`)
    setNovoChamado({ contrato_id: '', tipo: 'manutencao', titulo: '', descricao: '' })
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {perfil.nome}</p>
          <div className="header-actions">
            <button className="btn-ghost" onClick={onSair}>Sair</button>
          </div>
        </div>
      </header>
      <main className="container">
        <h2 className="page-title">Área do Inquilino</h2>
        {msg && <p className="msg">{msg}</p>}
        {erro && <p className="erro-box">{erro}</p>}
        <section>
          <h3>Meu contrato</h3>
          {contratos.map((c) => <p key={c.id as number}>{String((c.imoveis as Record<string, unknown>)?.titulo)} — aluguel {formatarReais(Number(c.aluguel))} — vence dia {String(c.dia_vencimento)} — de {formatarData(c.inicio)} a {formatarData(c.fim)}</p>)}
          {contratos.length === 0 && <p className="muted">Nenhum contrato vinculado ao seu acesso.</p>}
        </section>
        <section>
          <h3>Minhas cobranças</h3>
          {cobrancas.map((c) => (
            <div key={c.id as number} className="card cobranca-card">
              <p className="cobranca-topo"><span>{String(c.descricao)}</span><span className="cobranca-valor">{formatarReais(Number(c.valor))}</span></p>
              <p className="cobranca-detalhe">Vence {formatarData(c.vencimento)} • <StatusBadge valor={String(c.status)} /></p>
              {boletos.filter((b) => b.cobranca_id === c.id).map((b) => (
                <div key={b.id as number} className="pix-bloco">
                  <p><strong>Pix copia e cola:</strong></p>
                  <code>{String(b.pix_copia_cola)}</code>
                  <p><button onClick={() => void mostrarQr(b)}>Mostrar QR Code</button></p>
                  {qr[b.id as number] && <img className="qr-img" src={qr[b.id as number]} alt="QR Code Pix" />}
                </div>
              ))}
            </div>
          ))}
          {cobrancas.length === 0 && <p className="muted">Nenhuma cobrança.</p>}
          <p className="aviso">Pagamento somente por Pix direto ao proprietário. Não há boleto bancário nesta cobrança.</p>
        </section>
        <section>
          <h3>Meus chamados</h3>
          {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — <StatusBadge valor={String(c.status)} /></p>)}
          {chamados.length === 0 && <p className="muted">Nenhum chamado aberto.</p>}
          <h3>Abrir chamado</h3>
          <p className="muted">Conte o problema que a administração classifica de quem é a responsabilidade e direciona.</p>
          <form onSubmit={abrirChamado} className="form-grid form-narrow">
            <label>Contrato
              <select required value={novoChamado.contrato_id} onChange={(e) => setNovoChamado({ ...novoChamado, contrato_id: e.target.value })}>
                <option value="">Escolha o contrato…</option>
                {contratos.map((c) => <option key={c.id as number} value={String(c.id)}>{String((c.imoveis as Record<string, unknown>)?.titulo)} — aluguel {formatarReais(Number(c.aluguel))}</option>)}
              </select>
            </label>
            <label>Tipo
              <select value={novoChamado.tipo} onChange={(e) => setNovoChamado({ ...novoChamado, tipo: e.target.value })}>
                <option value="manutencao">Manutenção</option>
                <option value="financeiro">Financeiro</option>
                <option value="contrato">Contrato</option>
                <option value="documentos">Documentos</option>
                <option value="vistoria">Vistoria</option>
                <option value="vizinhanca">Vizinhança</option>
              </select>
            </label>
            <label>Título <input required placeholder="Ex.: Chuveiro sem acabamento no registro" value={novoChamado.titulo} onChange={(e) => setNovoChamado({ ...novoChamado, titulo: e.target.value })} /></label>
            <label>Descrição <textarea rows={3} required placeholder="O que aconteceu, onde e desde quando…" value={novoChamado.descricao} onChange={(e) => setNovoChamado({ ...novoChamado, descricao: e.target.value })} /></label>
            <button type="submit">Abrir chamado</button>
          </form>
        </section>
      </main>
    </div>
  )
}
