import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Chave publicável (sb_publishable_...). Aceita também a anon antiga.
const chave =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const configurado = Boolean(url && chave && !url.includes("SEU-PROJETO"));

// Um cliente só, mesmo quando o modo dev recarrega o arquivo
const g = globalThis as unknown as { __supabase?: SupabaseClient };

export const supabase =
  g.__supabase ??
  (g.__supabase = createClient(url || "http://localhost", chave || "sem-chave", {
    auth: { persistSession: true, autoRefreshToken: true },
  }));
