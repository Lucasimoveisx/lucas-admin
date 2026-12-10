import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { registrarErro, registrarSucesso, minutosRestantesBloqueio } from '../lib/bloqueio'
import { qrCodePix } from '../lib/qrcode'

// Portal do Inquilino: entra só com o código do contrato (6 caracteres).
// Só vê os dados daquele contrato — sem proprietário, sem taxa, sem repasses.
export default function Portal() {
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState('')
  const [dados, setDados] = useState<{ contrato: Record<string, unknown>; cobrancas: Record<string, unknown>[]; boletos: Record<string, unknown>[]; chamados: Record<string, unknown>[] } | null>(null)
  const [qr, setQr] = useState<Record<number, string>>({})

  async function acessar(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    const resto = minutosRestantesBloqueio(codigo, 'portal')
    if (resto > 0) {
      setErro(`Muitas tentativas. Aguarde ${resto} minuto(s).`)
      return
    }
    const { data: contrato } = await supabase
      .from('contratos')
      .select('*, imoveis(titulo, endereco)')
      .eq('codigo_portal', codigo.trim().toUpperCase())
      .single()
    if (!contrato) {
      registrarErro(codigo, 'portal')
      setErro('Código inválido.')
      return
    }
    registrarSucesso(codigo, 'portal')
    const { data: cobrancas } = await supabase.from('cobrancas').select('*').eq('contrato_id', contrato.id)
    const ids = (cobrancas ?? []).map((c) => c.id)
    const { data: boletos } = ids.length
      ? await supabase.from('boletos').select('*').in('cobranca_id', ids).eq('status', 'ativo')
      : { data: [] }
    const { data: chamados } = await supabase.from('chamados').select('*').eq('contrato_id', contrato.id)
    setDados({
      contrato: contrato as Record<string, unknown>,
      cobrancas: (cobrancas ?? []) as Record<string, unknown>[],
      boletos: (boletos ?? []) as Record<string, unknown>[],
      chamados: (chamados ?? []) as Record<string, unknown>[],
    })
  }

  async function mostrarQr(boleto: Record<string, unknown>) {
    if (typeof boleto.pix_copia_cola !== 'string') return
    const url = await qrCodePix(boleto.pix_copia_cola)
    setQr((q) => ({ ...q, [boleto.id as number]: url }))
  }

  if (!dados) {
    return (
      <div className="auth-wrap">
        <main className="auth-card">
          <h1>Portal do Inquilino</h1>
          <p className="muted" style={{ textAlign: 'center' }}>Digite o código de acesso do seu contrato.</p>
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
        </div>
      </header>
      <main className="container">
        <h2 className="page-title">Portal do Inquilino</h2>
        <section>
          <h3>Suas cobranças</h3>
          {dados.cobrancas.map((c) => (
            <div key={c.id as number} className="card" style={{ marginBottom: 12 }}>
              <p>{String(c.descricao)} — R$ {Number(c.valor).toFixed(2)} — vence {String(c.vencimento)} — {String(c.status)}</p>
              {dados.boletos.filter((b) => b.cobranca_id === c.id).map((b) => (
                <div key={b.id as number}>
                  <p><strong>Pix copia e cola:</strong></p>
                  <code>{String(b.pix_copia_cola)}</code>
                  <p><button onClick={() => mostrarQr(b)}>Mostrar QR Code</button></p>
                  {qr[b.id as number] && <img className="qr-img" src={qr[b.id as number]} alt="QR Code Pix" />}
                  <p className="aviso">Boleto bancário: simulado — não compensa em banco. Pague só pelo Pix.</p>
                </div>
              ))}
            </div>
          ))}
          {dados.cobrancas.length === 0 && <p className="muted">Nenhuma cobrança.</p>}
        </section>
        <section>
          <h3>Seus chamados</h3>
          {dados.chamados.map((ch) => (
            <p key={ch.id as number}>{String(ch.protocolo)} — {String(ch.titulo)} — {String(ch.status)}</p>
          ))}
          {dados.chamados.length === 0 && <p className="muted">Nenhum chamado aberto.</p>}
        </section>
      </main>
    </div>
  )
}
