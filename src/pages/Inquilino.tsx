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
    <main style={{ maxWidth: 800, margin: '0 auto', padding: 24 }}>
      <h1>Área do Inquilino — Olá, {perfil.nome}</h1>
      <h2>Meu contrato</h2>
      {contratos.map((c) => <p key={c.id as number}>{String((c.imoveis as Record<string, unknown>)?.titulo)} — aluguel R$ {Number(c.aluguel).toFixed(2)} — vence dia {String(c.dia_vencimento)}</p>)}
      <h2>Minhas cobranças</h2>
      {cobrancas.map((c) => <p key={c.id as number}>{String(c.descricao)} — R$ {Number(c.valor).toFixed(2)} — vence {String(c.vencimento)} — {String(c.status)}</p>)}
      <p>O Pix copia e cola e o QR Code de cada cobrança estão no Portal do Inquilino.</p>
      <h2>Meus chamados</h2>
      {chamados.map((c) => <p key={c.id as number}>{String(c.protocolo)} — {String(c.titulo)} — {String(c.status)}</p>)}
    </main>
  )
}
