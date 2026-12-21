import { createClient } from '@supabase/supabase-js'

// Pega só o primeiro valor: variáveis coladas no painel de hospedagem às vezes
// vêm com espaços, quebra de linha ou o valor repetido, e isso invalida a chave.
const limpar = v => (v ?? '').trim().split(/\s+/)[0]

const url = limpar(import.meta.env.VITE_SUPABASE_URL)
const key = limpar(import.meta.env.VITE_SUPABASE_ANON_KEY)

if (!url || !key) {
  throw new Error(
    'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env'
  )
}

export const supabase = createClient(url, key)
