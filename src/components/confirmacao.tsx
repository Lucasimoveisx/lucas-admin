import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export interface PedidoConfirmacao {
  titulo?: string
  mensagem: string
  confirmar?: string
  cancelar?: string
  perigo?: boolean
  /** Quando preenchido, exige digitar exatamente este texto (ex.: EXCLUIR). */
  textoDigitado?: string
}

type Confirmar = (pedido: PedidoConfirmacao | string) => Promise<boolean>
const Contexto = createContext<Confirmar | null>(null)

export function useConfirmacao(): Confirmar {
  const confirmar = useContext(Contexto)
  if (!confirmar) throw new Error('useConfirmacao precisa do ConfirmacaoProvider')
  return confirmar
}

export function ConfirmacaoProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null)
  const [digitado, setDigitado] = useState('')
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  const botaoCancelar = useRef<HTMLButtonElement | null>(null)

  const confirmar = useCallback<Confirmar>((entrada) => new Promise<boolean>((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setDigitado('')
    setPedido(typeof entrada === 'string' ? { mensagem: entrada } : entrada)
  }), [])

  const fechar = useCallback((ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setPedido(null)
    setDigitado('')
  }, [])

  useEffect(() => {
    if (!pedido) return
    botaoCancelar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [pedido, fechar])

  const podeConfirmar = !pedido?.textoDigitado || digitado.trim().toUpperCase() === pedido.textoDigitado.toUpperCase()

  return (
    <Contexto.Provider value={confirmar}>
      {children}
      {pedido && (
        <div className="confirmacao-fundo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(false) }}>
          <div className="confirmacao-cartao" role="alertdialog" aria-modal="true" aria-labelledby="confirmacao-titulo" aria-describedby="confirmacao-mensagem">
            <h2 id="confirmacao-titulo">{pedido.titulo ?? 'Confirmar ação'}</h2>
            <p id="confirmacao-mensagem" className="confirmacao-mensagem">{pedido.mensagem}</p>
            {pedido.textoDigitado && (
              <label className="confirmacao-digitar">
                Digite <strong>{pedido.textoDigitado}</strong> para confirmar
                <input autoFocus value={digitado} onChange={(e) => setDigitado(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && podeConfirmar) fechar(true) }} />
              </label>
            )}
            <div className="confirmacao-acoes">
              <button ref={botaoCancelar} type="button" onClick={() => fechar(false)}>{pedido.cancelar ?? 'Cancelar'}</button>
              <button type="button" disabled={!podeConfirmar}
                className={pedido.perigo ? 'btn-danger confirmacao-perigo' : 'btn-gold'}
                onClick={() => fechar(true)}>{pedido.confirmar ?? 'Confirmar'}</button>
            </div>
          </div>
        </div>
      )}
    </Contexto.Provider>
  )
}
