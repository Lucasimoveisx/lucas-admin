import { useEffect, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'

// Área do locador: só os próprios imóveis, recebimentos, repasses e chamados.
// Não vê taxa de administração de outros, nem dados de outros proprietários.
export default function Locador({ perfil }: { perfil: Profile }) {
  const [imoveis, setImoveis] = useState<Record<string, unknown>[]>([])
  const [repasses, setRepasses] = useState<Record<string, unknown>[]>([])
  const [chamados, setChamados] = useState<Record<string, unknown>[]>([])

  useEffect(() => {
    ;(async () => {
      const { data: im } = await supabase.from('imoveis').select('*').eq('proprietario_id', perfil.id)
      setImoveis((im ?? []) as Record<string, unknown>[])
      const { data: ct } = await supabase.from('contratos').select('id').eq('locador_id', perfil.id)
      const ids = (ct ?? []).map((c) => c.id)
      if (ids.length) {
        const { data: rp } = await supabase.from('repasses').select('*').in('contrato_id', ids)
        setRepasses((rp ?? []) as Record<string, unknown>[])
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
        <h2 className="page-title">Área do Locador</h2>
        <section>
          <h3>Meus imóveis</h3>
          {imoveis.map((i) => <p key={i.id as number}>{String(i.titulo)} — {String(i.endereco)} — aluguel R$ {Number(i.aluguel).toFixed(2)}</p>)}
          {imoveis.length === 0 && <p className="muted">Nenhum imóvel vinculado ao seu acesso.</p>}
        </section>
        <section>
          <h3>Repasses recebidos</h3>
          {repasses.map((r) => <p key={r.id as number}>{String(r.competencia)} — bruto R$ {Number(r.bruto).toFixed(2)} — líquido R$ {Number(r.liquido).toFixed(2)}</p>)}
          {repasses.length === 0 && <p className="muted">Nenhum repasse registrado.</p>}
        </section>
        <section>
          <h3>Chamados dos meus imóveis</h3>
          {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — {String(c.status)}</p>)}
          {chamados.length === 0 && <p className="muted">Nenhum chamado.</p>}
        </section>
      </main>
    </div>
  )
}
