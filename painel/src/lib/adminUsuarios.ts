import { chamarFuncao } from '@/lib/funcoes';
import type { Papel } from '@/lib/types';

/** Ações de usuário pela Edge Function "loc-usuarios" (a chave secreta fica só no Supabase) */
const FUNCAO = 'loc-usuarios';
const chamar = (corpo: Record<string, unknown>) => chamarFuncao(FUNCAO, corpo);

export type NovoUsuario = { nome: string; email: string; senha: string; papel: Papel };

export const criarUsuario = (d: NovoUsuario) =>
  chamarFuncao<{ id?: string }>(FUNCAO, { acao: 'criar', ...d, email: d.email.trim().toLowerCase() });
export const redefinirSenha = (usuarioId: string, senha: string) => chamar({ acao: 'senha', usuario_id: usuarioId, senha });
/** Desativar também bloqueia o login no Supabase e encerra as sessões abertas */
export const definirAtivo = (usuarioId: string, ativo: boolean) => chamar({ acao: 'ativo', usuario_id: usuarioId, ativo });
/** Para quem trocou ou perdeu o celular: apaga o app autenticador cadastrado */
export const liberarNovoCelular = (usuarioId: string) => chamar({ acao: 'mfa_reset', usuario_id: usuarioId });

/** Senha temporária forte e fácil de ditar (sem letras parecidas) */
export function gerarSenhaTemporaria() {
  const letras = 'abcdefghjkmnpqrstuvwxyz';
  const numeros = '23456789';
  const pega = (s: string) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  const parte = () => Array.from({ length: 4 }, () => pega(letras)).join('');
  return `${parte()}${pega(numeros)}${pega(numeros)}${parte()}`.replace(/^./, (c) => c.toUpperCase());
}
