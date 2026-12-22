import { Suspense, lazy, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase, type Profile } from './lib/supabase'
const Login = lazy(() => import('./pages/Login'))
const Convite = lazy(() => import('./pages/Convite'))
const Admin = lazy(() => import('./pages/Admin'))
const Locador = lazy(() => import('./pages/Locador'))
const Inquilino = lazy(() => import('./pages/Inquilino'))
const Portal = lazy(() => import('./pages/Portal'))
import { ConfirmacaoProvider } from './components/confirmacao'

export default function App() {
  const [perfil, setPerfil] = useState<Profile | null>(null)
  const [carregando, setCarregando] = useState(true)
  // Sessão existe, mas ainda não há profile: a pessoa se cadastrou por
  // convite e ainda não resgatou o código (ex.: precisa confirmar e-mail).
  const [semPerfil, setSemPerfil] = useState(false)

  useEffect(() => {
    let ativo = true

    async function sincronizarSessao() {
      const { data } = await supabase.auth.getSession()
      if (!ativo) return
      if (data.session) {
        const { data: p } = await supabase.from('profiles').select('*').eq('id', data.session.user.id).single()
        if (!ativo) return
        if (p) {
          setPerfil(p as Profile)
          setSemPerfil(false)
        } else {
          setPerfil(null)
          setSemPerfil(true)
        }
      } else {
        setPerfil(null)
        setSemPerfil(false)
      }
    }

    // Se a verificação da sessão demorar demais (ex.: lock de
    // autenticação travado no Safari, internet lenta), não deixa a
    // tela presa em "Carregando..." para sempre: depois de 8 segundos
    // mostra o app (vai para o login) e, se a sessão chegar depois,
    // o onAuthStateChange abaixo atualiza o perfil.
    void Promise.race([
      sincronizarSessao(),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]).finally(() => {
      if (ativo) setCarregando(false)
    })

    // A sessão pode chegar depois do carregamento (ex.: troca do código PKCE
    // do link de confirmação de e-mail). Sem escutar, o app não percebe a
    // sessão nova e manda a pessoa para o login.
    const { data: inscricao } = supabase.auth.onAuthStateChange((_evento, sessao) => {
      if (!ativo) return
      if (sessao) void sincronizarSessao()
      else {
        setPerfil(null)
        setSemPerfil(false)
      }
    })

    return () => {
      ativo = false
      inscricao.subscription.unsubscribe()
    }
  }, [])

  async function sair() {
    await supabase.auth.signOut()
    setPerfil(null)
    setSemPerfil(false)
  }

  if (carregando) return <p className="pagina-simples">Carregando…</p>

  return (
    <ConfirmacaoProvider>
    <BrowserRouter>
      <Suspense fallback={<p className="pagina-simples">Carregando…</p>}>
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
      </Suspense>
    </BrowserRouter>
    </ConfirmacaoProvider>
  )
}
