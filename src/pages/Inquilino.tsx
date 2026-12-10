import { useEffect, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'

// Área do inquilino (login): só o próprio contrato, cobranças com Pix e chamados.
export default function Inquilino({ perfil }: { perfil: Profile }) {
  const [contratos, setContratos] = useState<Record<string, unknown>[]>([])
  const [cobrancas, setCobrancas] = useState<Record<string, unknown>[]>([])
  const [chamados, setChamados] = useState<Record<string, unknown>[]>([])

  useEffect(() => {
    ;(async () => {
      const { data: ct } = await supabase.from('contratos').select('*, imoveis(titulo)').eq('inquilino_id', perfil.id)
      setContratos((ct ?? []) as Record<string, unknown>[])
      const ids = (ct ?? []).map((c) => c.id)
      if (ids.length) {
        const { data: co } = await supabase.from('cobrancas').select('*').in('contrato_id', ids)
        setCobrancas((co ?? []) as Record<string, unknown>[])
        const { data: ch } = await supabase.from('chamados').select('*').in('contrato_id', ids)
        setChamados((ch ?? []) as Record<string, unknown>[])
      }
    })()
  }, [perfil.id])

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <h1 className="app-title">Administração <span>de Imóveis</span></h1>
          <p className="header-greeting">Olá, {perfil.nome}</p>
        </div>
      </header>
      <main className="container">
        <h2 className="page-title">Área do Inquilino</h2>
        <section>
          <h3>Meu contrato</h3>
          {contratos.map((c) => <p key={c.id as number}>{String((c.imoveis as Record<string, unknown>)?.titulo)} — aluguel R$ {Number(c.aluguel).toFixed(2)} — vence dia {String(c.dia_vencimento)}</p>)}
          {contratos.length === 0 && <p className="muted">Nenhum contrato vinculado ao seu acesso.</p>}
        </section>
        <section>
          <h3>Minhas cobranças</h3>
          {cobrancas.map((c) => <p key={c.id as number}>{String(c.descricao)} — R$ {Number(c.valor).toFixed(2)} — vence {String(c.vencimento)} — {String(c.status)}</p>)}
          {cobrancas.length === 0 && <p className="muted">Nenhuma cobrança.</p>}
          <p className="muted">O Pix copia e cola e o QR Code de cada cobrança estão no Portal do Inquilino.</p>
        </section>
        <section>
          <h3>Meus chamados</h3>
          {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — {String(c.status)}</p>)}
          {chamados.length === 0 && <p className="muted">Nenhum chamado.</p>}
        </section>
      </main>
    </div>
  )
}
