// Página pública de cadastro por convite: /convite/:codigo e /cadastro.
// A pessoa entra com o código, confere o papel e o nome do sistema, cria
// a própria conta com e-mail e senha, e o profile nasce com o papel do
// convite. O código só pode ser usado uma vez (validação no servidor).
// O Portal do Inquilino continua separado: entra só com o código do
// contrato, sem login — veja src/pages/Portal.tsx.
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  consultarConvite,
  resgatarConvite,
  validarSenha,
  ROTULO_PAPEL,
  type ConviteValido,
} from '../lib/convites'

const CHAVE_CODIGO_SALVO = 'convite_codigo'

export default function Convite() {
  const { codigo: codigoParam } = useParams<{ codigo?: string }>()
  const navigate = useNavigate()
  const [codigo, setCodigo] = useState((codigoParam ?? localStorage.getItem(CHAVE_CODIGO_SALVO) ?? '').toUpperCase())
  const [convite, setConvite] = useState<ConviteValido | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')
  const [precisaConfirmarEmail, setPrecisaConfirmarEmail] = useState(false)
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')

  async function validar(cod: string) {
    const c = cod.trim().toUpperCase()
    if (c.length < 6) return
    setCarregando(true)
    setErro('')
    setConvite(null)
    try {
      const v = await consultarConvite(c)
      if (!v) {
        setErro('Código não encontrado. Confira as letras e tente de novo.')
      } else if (v.status !== 'pendente') {
        setErro(
          v.status === 'usado'
            ? 'Este código já foi usado.'
            : v.status === 'expirado'
              ? 'Este código expirou (vale 7 dias). Peça um novo código ao responsável.'
              : 'Este código foi revogado. Peça um novo código ao responsável.'
        )
      } else {
        setConvite(v)
        if (v.email_permitido) setEmail(v.email_permitido)
        localStorage.setItem(CHAVE_CODIGO_SALVO, c)
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui validar o código.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    // Valida o código da URL ou o código salvo (quem voltou após confirmar o e-mail).
    const inicial = (codigoParam ?? localStorage.getItem(CHAVE_CODIGO_SALVO) ?? '').toUpperCase()
    if (inicial.length >= 6) void validar(inicial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoParam])

  async function concluirCadastro() {
    // Para quem já confirmou o e-mail: entra e resgata o convite.
    setErro('')
    setMsg('')
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      setErro('Entre com o e-mail e a senha que você criou para concluir.')
      navigate('/login')
      return
    }
    try {
      await resgatarConvite(codigo, nome || data.session.user.email || '', telefone)
      localStorage.removeItem(CHAVE_CODIGO_SALVO)
      // Recarrega o app para ele buscar o perfil novo e abrir a área certa.
      window.location.assign('/')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui concluir o cadastro.')
    }
  }

  async function criarConta(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    setMsg('')
    if (!convite) return
    if (convite.email_permitido && email.trim().toLowerCase() !== convite.email_permitido.toLowerCase()) {
      setErro('Este convite é para outro e-mail. Use o e-mail indicado no convite.')
      return
    }
    const erroSenha = validarSenha(senha)
    if (erroSenha) return setErro(erroSenha)
    if (senha !== senha2) return setErro('As senhas não são iguais.')
    if (!nome.trim()) return setErro('Informe seu nome.')

    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password: senha,
      options: { data: { nome: nome.trim() } },
    })
    if (error || !data.user) {
      setErro(error?.message ?? 'Não consegui criar a conta. Verifique o e-mail e tente de novo.')
      return
    }
    if (data.session) {
      // Login imediato (confirmação de e-mail desligada): resgata já.
      await concluirCadastro()
      return
    }
    // Confirmação de e-mail ligada no Supabase: a conta foi criada, mas
    // ainda não há sessão. A pessoa confirma o e-mail e volta com o código.
    setPrecisaConfirmarEmail(true)
    setMsg('Conta criada! Confirme seu e-mail (olhe a caixa de entrada e o spam) e depois volte aqui com o mesmo código para concluir.')
  }

  return (
    <div className="auth-wrap">
      <main className="auth-card">
        <h1>Administração de Imóveis</h1>
        <p className="muted" style={{ textAlign: 'center' }}>Lucas Imóveis X — crie sua conta com o código de convite.</p>

        {!convite && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void validar(codigo)
            }}
          >
            <label>
              Código do convite
              <input required value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ex.: K7M2QX9P" maxLength={8} />
            </label>
            <button type="submit" disabled={carregando}>{carregando ? 'Validando…' : 'Validar código'}</button>
            {erro && <p className="erro">{erro}</p>}
            <div className="auth-links">
              <a href="/login">Voltar ao login</a>
              <a href="/portal">Sou inquilino(a) — entrar no Portal com o código do contrato (sem criar conta)</a>
            </div>
          </form>
        )}

        {convite && !precisaConfirmarEmail && (
          <form onSubmit={criarConta}>
            <p>
              Convite válido — papel: <strong>{ROTULO_PAPEL[convite.papel]}</strong>
              <br />
              Válido até: {new Date(convite.expira_em).toLocaleDateString('pt-BR')} (uso único)
            </p>
            <label>
              Nome completo
              <input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" />
            </label>
            <label>
              Telefone
              <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(11) 99999-9999" />
            </label>
            <label>
              E-mail
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={Boolean(convite.email_permitido)} />
            </label>
            <label>
              Senha (mínimo 8 caracteres, com letra e número)
              <input required type="password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
            <label>
              Confirmar senha
              <input required type="password" value={senha2} onChange={(e) => setSenha2(e.target.value)} />
            </label>
            {erro && <p className="erro">{erro}</p>}
            {msg && <p className="msg">{msg}</p>}
            <button type="submit">Criar minha conta</button>
            <p>
              <button type="button" onClick={() => { setConvite(null); setCodigo('') }}>Usar outro código</button>
            </p>
          </form>
        )}

        {precisaConfirmarEmail && (
          <div style={{ display: 'grid', gap: 12 }}>
            {msg && <p className="msg">{msg}</p>}
            {erro && <p className="erro">{erro}</p>}
            <p>Depois de confirmar o e-mail, entre com e-mail e senha e clique abaixo para concluir.</p>
            <label>
              Nome completo
              <input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" />
            </label>
            <label>
              Telefone
              <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(11) 99999-9999" />
            </label>
            <button onClick={() => void concluirCadastro()}>Já confirmei meu e-mail — concluir cadastro</button>
          </div>
        )}
      </main>
    </div>
  )
}
