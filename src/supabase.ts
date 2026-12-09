import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Indica se as variáveis VITE_SUPABASE_* foram configuradas no .env. */
export const isSupabaseConfigured = Boolean(url && publishableKey)

/** URL e chave públicas (apikey), usadas para consultar /auth/v1/settings. */
export const supabaseUrl = url ?? ''
export const supabasePublishableKey = publishableKey ?? ''

/**
 * Cliente público do Supabase. Usa apenas a chave publishable (segura no
 * navegador) — todas as permissões passam pelas políticas de RLS.
 */
export const supabase = createClient(
  url ?? 'https://supabase.invalid',
  publishableKey ?? 'missing-publishable-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Depois de confirmar o e-mail, o Supabase volta para o app com a sessão
      // no hash da URL; assim o cliente já entra logado.
      detectSessionInUrl: true,
    },
  },
)
