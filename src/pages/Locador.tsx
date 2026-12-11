import { useEffect, useState } from 'react'
import { supabase, type Profile } from '../lib/supabase'
import { formatarReais, formatarData } from '../lib/formatar'
import StatusBadge from '../components/StatusBadge'

// Área do locador: só os próprios imóveis, contratos, demonstrativos e chamados.
// Não vê taxa de administração de outros, nem dados de outros proprietários.
export default function Locador({ perfil, onSair }: { perfil: Profile; onSair: () => void }) {
  const [imoveis, setImoveis] = useState<Record<string, unknown>[]>([])
  const [contratos, setContratos] = useState<Record<string, unknown>[]>([])
  const [repasses, setRepasses] = useState<Record<string, unknown>[]>([])
  const [chamados, setChamados] = useState<Record<string, unknown>[]>([])

  useEffect(() => {
    ;(async () => {
      const { data: im } = await supabase.from('imoveis').select('*').eq('proprietario_id', perfil.id)
      setImoveis((im ?? []) as Record<string, unknown>[])
      const { data: ct } = await supabase.from('contratos').select('*').eq('locador_id', perfil.id)
      setContratos((ct ?? []) as Record<string, unknown>[])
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
          <div className="header-actions">
            <button className="btn-ghost" onClick={onSair}>Sair</button>
          </div>
        </div>
      </header>
      <main className="container">
        <h2 className="page-title">Área do Locador</h2>
        <section>
          <h3>Meus imóveis</h3>
          {imoveis.map((i) => <p key={i.id as number}>{String(i.titulo)} — {String(i.endereco)} — aluguel {formatarReais(Number(i.aluguel))}</p>)}
          {imoveis.length === 0 && <p className="muted">Nenhum imóvel vinculado ao seu acesso.</p>}
        </section>
        <section>
          <h3>Meus contratos</h3>
          {contratos.map((c) => <p key={c.id as number}>{String(c.inquilino_nome)} — aluguel {formatarReais(Number(c.aluguel))} — vence dia {String(c.dia_vencimento)} — de {formatarData(c.inicio)} a {formatarData(c.fim)} — <StatusBadge valor={String(c.status)} /></p>)}
          {contratos.length === 0 && <p className="muted">Nenhum contrato vinculado ao seu acesso.</p>}
        </section>
        <section>
          <h3>Demonstrativos mensais</h3>
          <p className="muted">O aluguel é pago direto a você. Aqui você vê o demonstrativo do mês e a taxa devida à administração (10% só a partir do 2º aluguel recebido).</p>
          {repasses.map((r) => <p key={r.id as number}>{String(r.competencia)} — recebido {formatarReais(Number(r.bruto))} — taxa {formatarReais(Number(r.taxa_valor))} — líquido {formatarReais(Number(r.liquido))}{r.pago_em ? ` — taxa paga em ${formatarData(r.pago_em)}` : ' — taxa a pagar'}</p>)}
          {repasses.length === 0 && <p className="muted">Nenhum demonstrativo registrado.</p>}
        </section>
        <section>
          <h3>Chamados dos meus imóveis</h3>
          {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — <StatusBadge valor={String(c.status)} /></p>)}
          {chamados.length === 0 && <p className="muted">Nenhum chamado.</p>}
        </section>
      </main>
    </div>
  )
}
