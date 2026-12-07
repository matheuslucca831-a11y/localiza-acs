import { tempoRelativo } from './formato';

export type Tablet = {
  id: string;
  nome_acs: string;
  unidade: string | null;
  microarea: string | null;
  patrimonio: string | null;
  ativo: boolean;
  codigo_cadastro: string | null;
  codigo_expira_em: string | null;
  cadastrado_em: string | null;
  ultimo_contato: string | null;
  ultima_lat: number | null;
  ultima_lng: number | null;
  ultima_precisao: number | null;
  ultima_posicao_em: string | null;
  bateria: number | null;
  carregando: boolean | null;
  gps_ativo: boolean | null;
  pontos_na_fila: number | null;
  versao_app: string | null;
  modelo: string | null;
  protegido: boolean | null;
  unidade_id: string | null;
  exp_inicio: string | null;
  exp_fim: string | null;
  exp_dias: number[] | null;
  criado_em: string;
};

/** Colunas lidas pelo painel (o hash do token fica de fora) */
export const COLUNAS_TABLET =
  'id,nome_acs,unidade,microarea,patrimonio,ativo,codigo_cadastro,codigo_expira_em,cadastrado_em,' +
  'ultimo_contato,ultima_lat,ultima_lng,ultima_precisao,ultima_posicao_em,bateria,carregando,gps_ativo,' +
  'pontos_na_fila,versao_app,modelo,protegido,unidade_id,exp_inicio,exp_fim,exp_dias,criado_em';

export type Unidade = {
  id: string;
  nome: string;
  telefone: string | null;
  endereco: string | null;
  lat: number | null;
  lng: number | null;
  posicao_conferida: boolean;
  ativa: boolean;
};
export const COLUNAS_UNIDADE = 'id,nome,telefone,endereco,lat,lng,posicao_conferida,ativa';

/** Distância em metros entre dois pontos (fórmula de haversine) */
export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export function textoDistancia(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
}

export type TipoComando = 'foto' | 'alarme' | 'parar_alarme';
export type StatusComando = 'pendente' | 'entregue' | 'concluido' | 'recusado' | 'expirado' | 'cancelado';

export type Comando = {
  id: string;
  tablet_id: string;
  tipo: TipoComando;
  status: StatusComando;
  detalhe: string | null;
  criado_em: string;
  expira_em: string;
  entregue_em: string | null;
  concluido_em: string | null;
};

export type Foto = {
  id: string;
  tablet_id: string;
  comando_id: string | null;
  caminho: string;
  lat: number | null;
  lng: number | null;
  precisao: number | null;
  tirada_em: string | null;
  criado_em: string;
};

export type Config = {
  hora_inicio: string;
  hora_fim: string;
  dias: number[];
  intervalo_seg: number;
  fuso: string;
};

export type Ponto = {
  lat: number;
  lng: number;
  precisao: number | null;
  capturado_em: string;
  sem_internet: boolean;
};

export type TipoEvento = 'gps_desligado' | 'gps_ligado' | 'sem_internet' | 'internet_voltou' | 'permissao_removida' | 'app_iniciado';
export type Evento = { id: number; tablet_id: string; tipo: TipoEvento; detalhe: string | null; quando: string };

export const ROTULO_TIPO: Record<TipoComando, string> = {
  foto: 'Pedido de foto',
  alarme: 'Alarme',
  parar_alarme: 'Parar alarme',
};

export const ROTULO_STATUS: Record<StatusComando, string> = {
  pendente: 'Aguardando o tablet',
  entregue: 'Recebido pelo tablet',
  concluido: 'Concluído',
  recusado: 'Recusado',
  expirado: 'Expirou',
  cancelado: 'Cancelado',
};

export const TOM_STATUS: Record<StatusComando, 'atencao' | 'info' | 'sucesso' | 'perigo' | 'neutro'> = {
  pendente: 'atencao',
  entregue: 'info',
  concluido: 'sucesso',
  recusado: 'perigo',
  expirado: 'perigo',
  cancelado: 'neutro',
};

export const EVENTOS: Record<TipoEvento, { rotulo: string; tom: 'perigo' | 'sucesso' | 'atencao' | 'info' }> = {
  gps_desligado: { rotulo: 'Localização desligada', tom: 'perigo' },
  gps_ligado: { rotulo: 'Localização religada', tom: 'sucesso' },
  sem_internet: { rotulo: 'Ficou sem internet', tom: 'atencao' },
  internet_voltou: { rotulo: 'Internet voltou', tom: 'sucesso' },
  permissao_removida: { rotulo: 'Permissão de localização removida', tom: 'perigo' },
  app_iniciado: { rotulo: 'App iniciado (tablet ligado ou reiniciado)', tom: 'info' },
};

export const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

// ---------------------------------------------------------------- expediente

type ComExpediente = Pick<Tablet, 'exp_inicio' | 'exp_fim' | 'exp_dias'>;

export function temExpedienteProprio(t: ComExpediente) {
  return Boolean(t.exp_inicio && t.exp_fim && t.exp_dias?.length);
}

/** Expediente do funcionário, se tiver um próprio; senão, o padrão */
export function configDoTablet(t: ComExpediente, cfg: Config | null): Config | null {
  if (cfg && temExpedienteProprio(t)) {
    return { ...cfg, hora_inicio: t.exp_inicio!, hora_fim: t.exp_fim!, dias: t.exp_dias! };
  }
  return cfg;
}

/** "Seg a Sex, 07:00–17:00" */
export function descreverExpediente(cfg: Pick<Config, 'hora_inicio' | 'hora_fim' | 'dias'> | null) {
  if (!cfg) return '—';
  const d = [...cfg.dias].sort((a, b) => a - b);
  const seguidos = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const dias = seguidos ? `${DIAS[d[0] - 1]} a ${DIAS[d[d.length - 1] - 1]}` : d.map((x) => DIAS[x - 1]).join(', ');
  return `${dias}, ${cfg.hora_inicio.slice(0, 5)}–${cfg.hora_fim.slice(0, 5)}`;
}

const SEMANA: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

export function dentroDoHorario(cfg: Config | null, quando: Date): boolean {
  if (!cfg) return true;
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: cfg.fuso, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(quando);
  const pega = (t: string) => partes.find((p) => p.type === t)?.value ?? '';
  const agora = (Number(pega('hour')) % 24) * 60 + Number(pega('minute'));
  return cfg.dias.includes(SEMANA[pega('weekday')]) && agora >= minutos(cfg.hora_inicio) && agora < minutos(cfg.hora_fim);
}

// ---------------------------------------------------------------- situação

export type ChaveSituacao = 'online' | 'sem_gps' | 'atraso' | 'offline' | 'fora' | 'aguardando' | 'desativado';
export type Situacao = { chave: ChaveSituacao; rotulo: string; cor: string; tom: 'sucesso' | 'perigo' | 'atencao' | 'neutro' | 'info' };

export const CORES = {
  online: '#046645',
  atencao: '#b7791f',
  perigo: '#c94a4a',
  neutro: '#94a3b8',
  info: '#004aad',
};

export function situacao(t: Tablet, padrao: Config | null, agora = Date.now()): Situacao {
  if (!t.ativo) return { chave: 'desativado', rotulo: 'Desativado', cor: CORES.neutro, tom: 'neutro' };
  if (!t.cadastrado_em) return { chave: 'aguardando', rotulo: 'Aguardando cadastro', cor: CORES.info, tom: 'info' };
  const cfg = configDoTablet(t, padrao);
  if (!dentroDoHorario(cfg, new Date(agora))) return { chave: 'fora', rotulo: 'Fora do expediente', cor: CORES.neutro, tom: 'neutro' };
  const intervalo = (cfg?.intervalo_seg ?? 30) * 1000;
  const idade = t.ultimo_contato ? agora - Date.parse(t.ultimo_contato) : Infinity;
  if (idade <= intervalo * 3 + 10_000) {
    if (t.gps_ativo === false) return { chave: 'sem_gps', rotulo: 'Localização desligada', cor: CORES.perigo, tom: 'perigo' };
    return { chave: 'online', rotulo: 'Online', cor: CORES.online, tom: 'sucesso' };
  }
  if (idade <= 15 * 60_000) return { chave: 'atraso', rotulo: `Sem sinal ${tempoRelativo(t.ultimo_contato, agora)}`, cor: CORES.atencao, tom: 'atencao' };
  return { chave: 'offline', rotulo: `Sem internet ${tempoRelativo(t.ultimo_contato, agora)}`, cor: CORES.perigo, tom: 'perigo' };
}

// ---------------------------------------------------------------- outros

/** Código de cadastro de 6 caracteres sem letras/números ambíguos (0/O, 1/I) */
/** Código de cadastro: 8 caracteres sem letras/números que se confundem (I, O, 0, 1) */
export function gerarCodigo() {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alfabeto[b % alfabeto.length]).join('');
}

/** "K7M2QX9P" -> "K7M2-QX9P" (mais fácil de ler e digitar) */
export const formatarCodigo = (c: string | null | undefined) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c ?? '');

/** Início do dia de hoje no fuso do expediente, em ISO */
export function inicioDeHoje(fuso = 'America/Sao_Paulo') {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(agora);
  const p = (t: string) => Number(partes.find((x) => x.type === t)?.value ?? 0);
  const decorrido = ((p('hour') % 24) * 3600 + p('minute') * 60 + p('second')) * 1000;
  return new Date(agora.getTime() - decorrido - agora.getMilliseconds()).toISOString();
}
