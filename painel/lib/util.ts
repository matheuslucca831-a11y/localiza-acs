import type { Config, StatusComando, Tablet, TipoComando } from "./tipos";

export const ROTULO_TIPO: Record<TipoComando, string> = {
  foto: "Pedido de foto",
  alarme: "Alarme",
  parar_alarme: "Parar alarme",
};

export const ROTULO_STATUS: Record<StatusComando, string> = {
  pendente: "Aguardando o tablet",
  entregue: "Recebido pelo tablet",
  concluido: "Concluído",
  recusado: "Recusado",
  expirado: "Expirou",
  cancelado: "Cancelado",
};

export const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

/** Minúsculas e sem acento, para busca. */
export function normalizar(s: string | null | undefined) {
  return (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

const SEMANA: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function minutos(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Expediente do funcionário, se tiver um próprio; senão, o padrão. */
export function configDoTablet(t: Pick<Tablet, "exp_inicio" | "exp_fim" | "exp_dias">, cfg: Config | null): Config | null {
  if (cfg && t.exp_inicio && t.exp_fim && t.exp_dias?.length) {
    return { ...cfg, hora_inicio: t.exp_inicio, hora_fim: t.exp_fim, dias: t.exp_dias };
  }
  return cfg;
}

export function temExpedienteProprio(t: Pick<Tablet, "exp_inicio" | "exp_fim" | "exp_dias">) {
  return Boolean(t.exp_inicio && t.exp_fim && t.exp_dias?.length);
}

/** "Seg a Sex, 07:00–13:00" */
export function descreverExpediente(cfg: Pick<Config, "hora_inicio" | "hora_fim" | "dias"> | null) {
  if (!cfg) return "—";
  const d = [...cfg.dias].sort((a, b) => a - b);
  const seguidos = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const dias = seguidos ? `${DIAS[d[0] - 1]} a ${DIAS[d[d.length - 1] - 1]}` : d.map((x) => DIAS[x - 1]).join(", ");
  return `${dias}, ${cfg.hora_inicio.slice(0, 5)}–${cfg.hora_fim.slice(0, 5)}`;
}

export function dentroDoHorario(cfg: Config | null, quando: Date): boolean {
  if (!cfg) return true;
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: cfg.fuso,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(quando);
  const pega = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia = SEMANA[pega("weekday")];
  const agora = (Number(pega("hour")) % 24) * 60 + Number(pega("minute"));
  return cfg.dias.includes(dia) && agora >= minutos(cfg.hora_inicio) && agora < minutos(cfg.hora_fim);
}

export function tempoRelativo(iso: string | null, agora = Date.now()) {
  if (!iso) return "nunca";
  const s = Math.max(0, Math.round((agora - Date.parse(iso)) / 1000));
  if (s < 60) return `há ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export function dataHora(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });
}

export function hora(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("pt-BR");
}

export type Situacao = { chave: "online" | "atraso" | "offline" | "fora" | "aguardando" | "desativado"; rotulo: string; cor: string };

export function situacao(t: Tablet, cfg: Config | null, agora = Date.now()): Situacao {
  if (!t.ativo) return { chave: "desativado", rotulo: "Desativado", cor: "#9aa0a6" };
  if (!t.cadastrado_em) return { chave: "aguardando", rotulo: "Aguardando cadastro", cor: "#4f7cff" };
  cfg = configDoTablet(t, cfg);
  if (!dentroDoHorario(cfg, new Date(agora))) {
    return { chave: "fora", rotulo: "Fora do expediente", cor: "#9aa0a6" };
  }
  const intervalo = (cfg?.intervalo_seg ?? 30) * 1000;
  const idade = t.ultimo_contato ? agora - Date.parse(t.ultimo_contato) : Infinity;
  if (idade <= intervalo * 3 + 10_000) return { chave: "online", rotulo: "Online", cor: "#1a9e5c" };
  if (idade <= 15 * 60_000) return { chave: "atraso", rotulo: `Sem sinal ${tempoRelativo(t.ultimo_contato, agora)}`, cor: "#e3a008" };
  return { chave: "offline", rotulo: `Offline ${tempoRelativo(t.ultimo_contato, agora)}`, cor: "#d93025" };
}

/** Código de cadastro de 6 caracteres sem letras/números ambíguos (0/O, 1/I). */
export function gerarCodigo() {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alfabeto[b % alfabeto.length]).join("");
}

/** Início do dia de hoje no fuso do expediente, em ISO. */
export function inicioDeHoje(fuso = "America/Sao_Paulo") {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const p = (t: string) => Number(partes.find((x) => x.type === t)?.value ?? 0);
  const decorrido = ((p("hour") % 24) * 3600 + p("minute") * 60 + p("second")) * 1000;
  return new Date(agora.getTime() - decorrido - agora.getMilliseconds()).toISOString();
}
