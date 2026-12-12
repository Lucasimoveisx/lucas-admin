import { createClient } from '@supabase/supabase-js'

// Nenhuma chave embutida: tudo vem de variáveis de ambiente.
// Crie um arquivo .env a partir de .env.example (nunca commite o .env).
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !anonKey) {
  console.warn(
    'Supabase não configurado: crie .env com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example).'
  )
}

export const supabase = createClient(url ?? '', anonKey ?? '', {
  auth: {
    // Sem o lock de autenticação do navegador: no Safari (iPhone) ele
    // pode travar e o getSession() nunca responde, deixando a tela
    // presa em "Carregando...". Aqui é um app pequeno (Lucas e Alice),
    // então dispensar o lock não traz problema.
    lock: async (_nome, _timeout, fn) => await fn(),
  },
})

export const isSupabaseConfigured = Boolean(url && anonKey)

export type Papel = 'admin' | 'locador' | 'inquilino'

export interface Profile {
  id: string
  nome: string
  telefone: string | null
  email: string
  papel: Papel
  responsavel: boolean
  ativo: boolean
}
