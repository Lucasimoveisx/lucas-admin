// Página pública de cadastro por convite: /convite/:codigo e /cadastro.
// A pessoa entra com o código, confere o papel e o nome do sistema, cria
// a própria conta com e-mail e senha, e o profile nasce com o papel do
// convite. O código só pode ser usado uma vez (validação no servidor).
// O Portal do Inquilino continua separado: entra só com o código do
// contrato, sem login — veja src/pages/Portal.tsx.
import { useEffect, useRef, useState } from 'react'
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
// Cadastro criado, aguardando a confirmação do e-mail: fica salvo para a
// tela de concluir continuar valendo mesmo se a pessoa sair da página
// (ex.: clicou no link do e-mail e voltou). Não guarda senha.
const CHAVE_CADASTRO_PENDENTE = 'convite_pendente'

interface CadastroPendente {
  codigo: string
  nome: string
  telefone: string
  email: string
}

function lerCadastroPendente(): CadastroPendente | null {
  try {
    const raw = localStorage.getItem(CHAVE_CADASTRO_PENDENTE)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<CadastroPendente>
    if (typeof v.codigo !== 'string' || !v.codigo) return null
    return {
      codigo: v.codigo.toUpperCase(),
      nome: typeof v.nome === 'string' ? v.nome : '',
      telefone: typeof v.telefone === 'string' ? v.telefone : '',
      email: typeof v.email === 'string' ? v.email : '',
    }
  } catch {
    return null
  }
}

function salvarCadastroPendente(p: CadastroPendente) {
  localStorage.setItem(CHAVE_CADASTRO_PENDENTE, JSON.stringify(p))
}

function limparCadastroPendente() {
  localStorage.removeItem(CHAVE_CADASTRO_PENDENTE)
}

export default function Convite() {
  const { codigo: codigoParam } = useParams<{ codigo?: string }>()
  const navigate = useNavigate()
  const [codigo, setCodigo] = useState((codigoParam ?? localStorage.getItem(CHAVE_CODIGO_SALVO) ?? '').toUpperCase())
  const [convite, setConvite] = useState<ConviteValido | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')
  const [precisaConfirmarEmail, setPrecisaConfirmarEmail] = useState(false)
  // Espelho do convite validado, para a assinatura de sessão abaixo
  // conseguir reagir mesmo quando a sessão chega depois da validação.
  const conviteRef = useRef<ConviteValido | null>(null)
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
    conviteRef.current = null
    setPrecisaConfirmarEmail(false)
    const pendente = lerCadastroPendente()
    try {
      const v = await consultarConvite(c)
      if (!v) {
        setErro('Código não encontrado. Confira as letras e tente de novo.')
        if (pendente?.codigo === c) limparCadastroPendente()
      } else if (v.status !== 'pendente') {
        setErro(
          v.status === 'usado'
            ? 'Este código já foi usado.'
            : v.status === 'expirado'
              ? 'Este código expirou (vale 7 dias). Peça um novo código ao responsável.'
              : 'Este código foi revogado. Peça um novo código ao responsável.'
        )
        if (pendente?.codigo === c) limparCadastroPendente()
      } else {
        setConvite(v)
        conviteRef.current = v
        if (v.email_permitido) setEmail(v.email_permitido)
        localStorage.setItem(CHAVE_CODIGO_SALVO, c)
        // Quem já criou a conta e voltou após confirmar o e-mail: mostra a
        // tela de concluir, com os dados que foram salvos.
        if (pendente && pendente.codigo === c) {
          if (pendente.nome) setNome(pendente.nome)
          if (pendente.telefone) setTelefone(pendente.telefone)
          if (pendente.email) setEmail(pendente.email)
          setPrecisaConfirmarEmail(true)
          setMsg('Conta criada! Confirme seu e-mail (olhe a caixa de entrada e o spam) e depois volte aqui com o mesmo código para concluir.')
        } else {
          // Mesmo sem o cadastro salvo (ex.: confirmou o e-mail em outro
          // navegador): se já existe sessão e o e-mail bate com o convite,
          // mostra a tela de concluir direto.
          const { data } = await supabase.auth.getSession()
          const emailSessao = data.session?.user.email?.toLowerCase() ?? ''
          if (emailSessao && (!v.email_permitido || v.email_permitido.toLowerCase() === emailSessao)) {
            setEmail(data.session?.user.email ?? '')
            const nomeMeta = (data.session?.user.user_metadata as { nome?: string } | undefined)?.nome
            if (nomeMeta) setNome(nomeMeta)
            setPrecisaConfirmarEmail(true)
            setMsg('E-mail confirmado! Clique abaixo para concluir seu cadastro.')
          }
        }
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
    // A sessão pode chegar depois da validação (troca do código da
    // confirmação do e-mail): quando chegar, mostra a tela de concluir.
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, sessao) => {
      if (!sessao) return
      const v = conviteRef.current
      if (!v) return
      const emailSessao = sessao.user.email?.toLowerCase() ?? ''
      if (v.email_permitido && v.email_permitido.toLowerCase() !== emailSessao) return
      setEmail(sessao.user.email ?? '')
      const nomeMeta = (sessao.user.user_metadata as { nome?: string } | undefined)?.nome
      if (nomeMeta) setNome((n) => n || nomeMeta)
      setPrecisaConfirmarEmail(true)
      setMsg('E-mail confirmado! Clique abaixo para concluir seu cadastro.')
    })
    return () => {
      sub.subscription.unsubscribe()
    }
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
      limparCadastroPendente()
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
      options: {
        data: { nome: nome.trim() },
        // O link de confirmação volta direto para esta página do convite.
        emailRedirectTo: `${window.location.origin}/convite/${codigo.trim().toUpperCase()}`,
      },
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
    // Salva o cadastro pendente para a tela de concluir continuar valendo
    // mesmo se ela sair da página.
    salvarCadastroPendente({
      codigo: codigo.trim().toUpperCase(),
      nome: nome.trim(),
      telefone: telefone.trim(),
      email: email.trim().toLowerCase(),
    })
    setPrecisaConfirmarEmail(true)
    setMsg('Conta criada! Confirme seu e-mail (olhe a caixa de entrada e o spam) e depois volte aqui com o mesmo código para concluir.')
  }

  return (
    <div className="auth-wrap">
      <main className="auth-card">
        <h1>Administração de Imóveis</h1>
        <p className="muted text-center">Lucas Imóveis X — crie sua conta com o código de convite.</p>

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
          <div className="form-stack">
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
