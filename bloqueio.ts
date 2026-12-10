// Bloqueio após 5 erros por 15 minutos (login e código do portal).
// Neste esqueleto o contador fica no navegador (localStorage), por
// identificador (e-mail/telefone ou código). Em produção, mover para uma
// Edge Function do Supabase com service_role, lendo a tabela
// tentativas_acesso — o cliente nunca deve confiar só no próprio contador.

const MAX_ERROS = 5
const BLOQUEIO_MS = 15 * 60 * 1000

interface Estado {
  erros: number
  bloqueadoAte: number | null
}

function chave(id: string, canal: string) {
  return `bloqueio:${canal}:${id.toLowerCase().trim()}`
}

function ler(id: string, canal: string): Estado {
  try {
    return JSON.parse(localStorage.getItem(chave(id, canal)) ?? '{"erros":0,"bloqueadoAte":null}')
  } catch {
    return { erros: 0, bloqueadoAte: null }
  }
}

export function minutosRestantesBloqueio(id: string, canal: 'login' | 'portal'): number {
  const e = ler(id, canal)
  if (!e.bloqueadoAte) return 0
  const resto = e.bloqueadoAte - Date.now()
  return resto > 0 ? Math.ceil(resto / 60000) : 0
}

export function registrarErro(id: string, canal: 'login' | 'portal'): number {
  const e = ler(id, canal)
  e.erros += 1
  if (e.erros >= MAX_ERROS) e.bloqueadoAte = Date.now() + BLOQUEIO_MS
  localStorage.setItem(chave(id, canal), JSON.stringify(e))
  return e.erros
}

export function registrarSucesso(id: string, canal: 'login' | 'portal') {
  localStorage.removeItem(chave(id, canal))
}
