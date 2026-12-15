import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, type Profile } from '../lib/supabase'

function CampoSenha({ rotulo, valor, onChange, autoComplete }: {
  rotulo: string; valor: string; onChange: (valor: string) => void; autoComplete: string
}) {
  const [visivel, setVisivel] = useState(false)
  return (
    <label>{rotulo}
      <span className="campo-senha">
        <input required type={visivel ? 'text' : 'password'} autoComplete={autoComplete} value={valor} onChange={(e) => onChange(e.target.value)} />
        <button
          type="button"
          className="btn-ver-senha"
          aria-label={visivel ? 'Ocultar senha' : 'Ver senha'}
          aria-pressed={visivel}
          title={visivel ? 'Ocultar senha' : 'Ver senha'}
          onClick={() => setVisivel((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visivel && <path d="M4 4l16 16" />}
          </svg>
          <span>{visivel ? 'Ocultar' : 'Ver'}</span>
        </button>
      </span>
    </label>
  )
}

export default function Login({ onLogin }: { onLogin: (p: Profile) => void }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [modoRecuperacao, setModoRecuperacao] = useState(false)
  const [novaSenha, setNovaSenha] = useState('')
  const [novaSenha2, setNovaSenha2] = useState('')
  const navigate = useNavigate()

  // Link de recuperação de senha do Supabase: chega como
  // /login#access_token=...&refresh_token=...&type=recovery
  // (o navegador consome o código do link ao abrir, mas a sessão
  // fica salva — então vale também sessão já existente)
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (hash.get('type') === 'recovery' && hash.get('access_token')) {
      supabase.auth
        .setSession({
          access_token: hash.get('access_token') || '',
          refresh_token: hash.get('refresh_token') || '',
        })
        .then(({ error }) => {
          if (error) {
            setErro('Link de recuperação inválido ou expirado. Peça um novo e-mail de recuperação.')
          } else {
            setModoRecuperacao(true)
          }
        })
    } else {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) setModoRecuperacao(true)
      })
    }
  }, [])

  async function voltarAoLogin() {
    await supabase.auth.signOut()
    window.history.replaceState(null, '', '/login')
    setModoRecuperacao(false)
    setErro('')
    setOk('')
  }

  async function redefinir(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    setOk('')
    if (novaSenha.length < 6) {
      setErro('A senha precisa ter pelo menos 6 caracteres.')
      return
    }
    if (novaSenha !== novaSenha2) {
      setErro('As senhas não são iguais. Digite a mesma nos dois campos.')
      return
    }
    const { error } = await supabase.auth.updateUser({ password: novaSenha })
    if (error) {
      setErro('Não foi possível trocar a senha. O link pode ter expirado — peça um novo e-mail de recuperação.')
      return
    }
    await supabase.auth.signOut()
    window.history.replaceState(null, '', '/login')
    setModoRecuperacao(false)
    setNovaSenha('')
    setNovaSenha2('')
    setOk('Senha criada! Agora entre com o e-mail e a senha nova.')
  }

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error || !data.user) {
      setErro('E-mail ou senha incorretos.')
      return
    }
    const { data: perfil } = await supabase.from('profiles').select('*').eq('id', data.user.id).single()
    if (!perfil) {
      // Conta criada por convite, mas o cadastro ainda não foi concluído
      // (ex.: confirmou o e-mail e ainda não resgatou o código). Mantém a
      // sessão e manda concluir o cadastro.
      navigate('/cadastro')
      return
    }
    if (!perfil.ativo) {
      setErro('Acesso desativado. Fale com o responsável.')
      await supabase.auth.signOut()
      return
    }
    onLogin(perfil as Profile)
    // Registra o último acesso (migration 0005). Se a coluna ainda não
    // existir, o erro é ignorado — o login continua normal.
    supabase
      .from('profiles')
      .update({ ultimo_acesso: new Date().toISOString() })
      .eq('id', data.user.id)
      .then(() => {})
    navigate(perfil.papel === 'admin' ? '/admin' : perfil.papel === 'locador' ? '/locador' : '/inquilino')
  }

  return (
    <div className="auth-wrap">
      <main className="auth-card">
        <div className="auth-icon" aria-hidden="true">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" />
            <path d="M9 11.5l2 2 4-4.5" />
          </svg>
        </div>
        <h1>Sistema de Administração de Imóveis</h1>
        <p className="auth-marca">Exclusivo Lucas ImoveisX</p>
        {modoRecuperacao ? (
          <>
            <p className="muted text-center">Crie sua senha nova para entrar no painel.</p>
            <form onSubmit={redefinir}>
              <CampoSenha rotulo="Nova senha" valor={novaSenha} onChange={setNovaSenha} autoComplete="new-password" />
              <CampoSenha rotulo="Repita a nova senha" valor={novaSenha2} onChange={setNovaSenha2} autoComplete="new-password" />
              {erro && <p className="erro">{erro}</p>}
              <button type="submit">Criar senha nova</button>
              <p className="text-center">
                <button type="button" className="btn-link" onClick={() => void voltarAoLogin()}>Voltar ao login</button>
              </p>
            </form>
          </>
        ) : (
          <>
            <p className="muted text-center">Entre com e-mail e senha.</p>
            <form onSubmit={entrar}>
              <label>E-mail <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <CampoSenha rotulo="Senha" valor={senha} onChange={setSenha} autoComplete="current-password" />
              {erro && <p className="erro">{erro}</p>}
              {ok && <p className="ok">{ok}</p>}
              <button type="submit">Entrar no painel</button>
            </form>
            <div className="auth-links">
              <a href="/cadastro">Recebi um código de convite — criar minha conta</a>
              <a href="/portal">Sou inquilino(a) — entrar no Portal com o código do contrato</a>
              <p className="muted">Esqueceu a senha? Peça ao responsável, que redefine no Gerenciador de acessos.</p>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
