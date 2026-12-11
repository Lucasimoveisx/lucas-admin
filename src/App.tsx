import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase, type Profile } from './lib/supabase'
import Login from './pages/Login'
import Convite from './pages/Convite'
import Admin from './pages/Admin'
import Locador from './pages/Locador'
import Inquilino from './pages/Inquilino'
import Portal from './pages/Portal'

export default function App() {
  const [perfil, setPerfil] = useState<Profile | null>(null)
  const [carregando, setCarregando] = useState(true)
  // Sessão existe, mas ainda não há profile: a pessoa se cadastrou por
  // convite e ainda não resgatou o código (ex.: precisa confirmar e-mail).
  const [semPerfil, setSemPerfil] = useState(false)

  useEffect(() => {
    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session) {
        const { data: p } = await supabase.from('profiles').select('*').eq('id', data.session.user.id).single()
        if (p) setPerfil(p as Profile)
        else setSemPerfil(true)
      }
      setCarregando(false)
    })()
  }, [])

  async function sair() {
    await supabase.auth.signOut()
    setPerfil(null)
    setSemPerfil(false)
  }

  if (carregando) return <p className="pagina-simples">Carregando…</p>

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login onLogin={(p) => { setPerfil(p); setSemPerfil(false) }} />} />
        <Route path="/convite/:codigo" element={<Convite />} />
        <Route path="/cadastro" element={<Convite />} />
        <Route path="/cadastro/:codigo" element={<Convite />} />
        <Route path="/portal" element={<Portal />} />
        <Route path="/admin" element={perfil?.papel === 'admin' ? <Admin perfil={perfil} onSair={sair} /> : <Navigate to="/login" />} />
        <Route path="/locador" element={perfil?.papel === 'locador' ? <Locador perfil={perfil} onSair={sair} /> : <Navigate to="/login" />} />
        <Route path="/inquilino" element={perfil?.papel === 'inquilino' ? <Inquilino perfil={perfil} onSair={sair} /> : <Navigate to="/login" />} />
        <Route
          path="/"
          element={
            <Navigate
              to={
                perfil
                  ? perfil.papel === 'admin'
                    ? '/admin'
                    : perfil.papel === 'locador'
                      ? '/locador'
                      : '/inquilino'
                  : semPerfil
                    ? '/cadastro'
                    : '/login'
              }
            />
          }
        />
        <Route path="*" element={<p className="pagina-simples">Página não encontrada. <a href="/login">Voltar ao login</a></p>} />
      </Routes>
    </BrowserRouter>
  )
}
