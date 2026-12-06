/** Minúsculas e sem acento, para busca */
export const normalizar = (t: string | null | undefined) =>
  (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const FUSO = 'America/Sao_Paulo';

export function dataHoraBR(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
}

export function horaBR(iso: string | null | undefined, segundos = false) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', ...(segundos ? { second: '2-digit' } : {}) });
}

/** "agora", "há 3 min", "há 2 h", "há 4 dias" */
export function tempoRelativo(iso: string | null | undefined, agora = Date.now()) {
  if (!iso) return 'nunca';
  const s = Math.max(0, Math.round((agora - Date.parse(iso)) / 1000));
  if (s < 45) return 'agora';
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export function hojeISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date());
}

export function somarDias(dataISO: string, dias: number) {
  const d = new Date(`${dataISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Erros do banco em português, para leigos */
export function mensagemErro(e: { message?: string; code?: string } | null | undefined) {
  const m = e?.message ?? '';
  if (!m) return 'Não foi possível concluir. Tente novamente.';
  if (/row-level security|permission denied|42501/i.test(m) || e?.code === '42501') {
    return 'O seu acesso não permite fazer isso (ou a sessão precisa do código do app autenticador).';
  }
  if (/JWT|expired|token/i.test(m)) return 'A sessão expirou. Saia e entre de novo.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet.';
  if (/check constraint "tablets_expediente_check"/i.test(m)) return 'Expediente inválido: o fim precisa ser depois do início e com pelo menos um dia.';
  if (/duplicate key/i.test(m)) return 'Já existe um cadastro com esses dados.';
  return m;
}
