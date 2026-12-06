import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizarUrl } from '@/lib/url';

/** Um cliente só por aba (o modo de desenvolvimento recarrega os arquivos e criaria vários) */
let cliente: SupabaseClient | null = null;

/** Cliente para componentes 'use client'. Aceita a chave nova (publishable) ou a anon antiga. */
export function createClient(): SupabaseClient {
  if (cliente) return cliente;
  cliente = createBrowserClient(
    normalizarUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? 'https://configure-o-supabase.invalid',
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
  );
  return cliente;
}
