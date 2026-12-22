import { useState } from 'react'
import { consultarPortal, type DadosPortal, type BoletoPortal } from '../lib/portal'
import StatusBadge from '../components/StatusBadge'
import { registrarErro, registrarSucesso, minutosRestantesBloqueio } from '../lib/bloqueio'
import { qrCodePix } from '../lib/qrcode'
import { formatarReais, formatarData } from '../lib/formatar'

// Portal do Inquilino: entra só com o código do contrato (6 caracteres).
// Só vê os dados daquele contrato — sem proprietário, sem taxa, sem repasses.
// Os dados vêm da função consultar_portal no servidor (migration 0004):
// o navegador nunca lê as tabelas direto, porque o acesso anônimo não
// tem permissão nelas. Abrir chamado continua só na área logada.
// Limitação conhecida: o código tem 6 caracteres e o bloqueio após 5
// tentativas erradas é local a este navegador — trocar de navegador ou
// limpar os dados zera o contador. O código é um atalho prático, não
// uma senha forte.
export default function Portal() {
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState('')
  const [dados, setDados] = useState<DadosPortal | null>(null)
  const [qr, setQr] = useState<Record<number, string>>({})

  async function acessar(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    const resto = minutosRestantesBloqueio(codigo, 'portal')
    if (resto > 0) {
      setErro(`Muitas tentativas. Aguarde ${resto} minuto(s).`)
      return
    }
    let dadosPortal: DadosPortal | null
    try {
      dadosPortal = await consultarPortal(codigo)
    } catch {
      // Erro de rede ou do servidor: mensagem simples, sem detalhe técnico.
      setErro('Não consegui abrir o portal agora. Confira o código e tente de novo.')
      return
    }
    if (!dadosPortal) {
      registrarErro(codigo, 'portal')
      setErro('Código inválido.')
      return
    }
    registrarSucesso(codigo, 'portal')
    setDados(dadosPortal)
  }

  async function mostrarQr(boleto: BoletoPortal) {
    if (typeof boleto.pix_copia_cola !== 'string') return
    const url = await qrCodePix(boleto.pix_copia_cola)
    setQr((q) => ({ ...q, [boleto.id as number]: url }))
  }

  function sairDoPortal() {
    setDados(null)
    setCodigo('')
    setQr({})
    setErro('')
  }

  if (!dados) {
    return (
      <div className="auth-wrap">
        <main className="auth-card">
          <h1>Portal do Inquilino</h1>
          <p className="muted text-center">Digite o código de acesso do seu contrato.</p>
          <form onSubmit={acessar}>
            <label>Código do contrato
              <input required value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ex.: ABC123" maxLength={6} />
            </label>
            {erro && <p className="erro">{erro}</p>}
            <button type="submit">Acessar</button>
          </form>
          <div className="auth-links"><a href="/login">Voltar ao login</a></div>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {String(dados.contrato.inquilino_nome)}</p>
          <div className="header-actions">
            <button className="btn-ghost" onClick={sairDoPortal}>Sair do portal</button>
          </div>
        </div>
      </header>
      <main className="container">
        <h2 className="page-title">Portal do Inquilino</h2>
        <section>
          <h3>Suas cobranças</h3>
          {dados.cobrancas.map((c) => (
            <div key={c.id as number} className="card cobranca-card">
              <p className="cobranca-topo"><span>{String(c.descricao)}</span><span className="cobranca-valor">{formatarReais(Number(c.valor))}</span></p>
              <p className="cobranca-detalhe">Vence {formatarData(c.vencimento)} • <StatusBadge valor={String(c.status)} /></p>
              {dados.boletos.filter((b) => b.cobranca_id === c.id).map((b) => (
                <div key={b.id as number} className="pix-bloco">
                  <p><strong>Pix copia e cola:</strong></p>
                  <code>{String(b.pix_copia_cola)}</code>
                  <p><button onClick={() => mostrarQr(b)}>Mostrar QR Code</button></p>
                  {qr[b.id as number] && <img className="qr-img" src={qr[b.id as number]} alt="QR Code Pix" />}
                  <p className="aviso">Pagamento somente por Pix direto ao proprietário. Não há boleto bancário nesta cobrança.</p>
                </div>
              ))}
            </div>
          ))}
          {dados.cobrancas.length === 0 && <p className="muted">Nenhuma cobrança.</p>}
        </section>
        <section>
          <h3>Seus chamados</h3>
          {dados.chamados.map((ch) => (
            <p key={ch.id as number}>{String(ch.protocolo)} — {String(ch.titulo)} — <StatusBadge valor={String(ch.status)} /></p>
          ))}
          {dados.chamados.length === 0 && <p className="muted">Nenhum chamado aberto.</p>}
        </section>
      </main>
    </div>
  )
}
