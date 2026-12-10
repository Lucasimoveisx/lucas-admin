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
    <main style={{ maxWidth: 420, margin: '80px auto', padding: 24 }}>
      <h1>Administração de Locações</h1>
      <p>Entre com e-mail e senha. Após 5 erros, o acesso bloqueia por 15 minutos.</p>
      <form onSubmit={entrar} style={{ display: 'grid', gap: 12 }}>
        <label>E-mail <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha <input required type="password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        {erro && <p style={{ color: 'red' }}>{erro}</p>}
        <button type="submit">Entrar</button>
      </form>
      <p><a href="/cadastro">Recebi um código de convite — criar minha conta</a></p>
      <p><a href="/portal">Sou inquilino(a) — entrar no Portal com o código do contrato</a></p>
      <p style={{ fontSize: 13, color: '#666' }}>Esqueceu a senha? Peça ao responsável, que redefine na aba Acessos.</p>
    </main>
  )
}
