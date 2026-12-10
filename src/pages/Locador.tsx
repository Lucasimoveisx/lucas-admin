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
    <main style={{ maxWidth: 800, margin: '0 auto', padding: 24 }}>
      <h1>Área do Locador — Olá, {perfil.nome}</h1>
      <h2>Meus imóveis</h2>
      {imoveis.map((i) => <p key={i.id as number}>{String(i.titulo)} — {String(i.endereco)} — aluguel R$ {Number(i.aluguel).toFixed(2)}</p>)}
      {imoveis.length === 0 && <p>Nenhum imóvel vinculado ao seu acesso.</p>}
      <h2>Repasses recebidos</h2>
      {repasses.map((r) => <p key={r.id as number}>{String(r.competencia)} — bruto R$ {Number(r.bruto).toFixed(2)} — líquido R$ {Number(r.liquido).toFixed(2)}</p>)}
      <h2>Chamados dos meus imóveis</h2>
      {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — {String(c.status)}</p>)}
    </main>
  )
}
