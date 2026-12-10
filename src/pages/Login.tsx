import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, type Profile } from '../lib/supabase'
import { registrarErro, registrarSucesso, minutosRestantesBloqueio } from '../lib/bloqueio'

export default function Login({ onLogin }: { onLogin: (p: Profile) => void }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const navigate = useNavigate()

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    const resto = minutosRestantesBloqueio(email, 'login')
    if (resto > 0) {
      setErro(`Muitas tentativas. Aguarde ${resto} minuto(s) e tente de novo.`)
      return
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error || !data.user) {
      registrarErro(email, 'login')
      setErro('E-mail ou senha incorretos.')
      return
    }
    registrarSucesso(email, 'login')
    const { data: perfil } = await supabase.from('profiles').select('*').eq('id', data.user.id).single()
    if (!perfil || !perfil.ativo) {
      setErro('Acesso desativado. Fale com o responsável.')
      await supabase.auth.signOut()
      return
    }
    onLogin(perfil as Profile)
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
        <h1>Administração de Imóveis</h1>
        <p className="muted" style={{ textAlign: 'center' }}>Entre com e-mail e senha. Após 5 erros, o acesso bloqueia por 15 minutos.</p>
        <form onSubmit={entrar}>
          <label>E-mail <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Senha <input required type="password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
          {erro && <p className="erro">{erro}</p>}
          <button type="submit">Entrar no painel</button>
        </form>
        <div className="auth-links">
          <a href="/cadastro">Recebi um código de convite — criar minha conta</a>
          <a href="/portal">Sou inquilino(a) — entrar no Portal com o código do contrato</a>
          <p className="muted">Esqueceu a senha? Peça ao responsável, que redefine na aba Acessos.</p>
        </div>
      </main>
    </div>
  )
}
