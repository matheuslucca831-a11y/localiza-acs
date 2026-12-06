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
  /** Expediente próprio do funcionário (todos null = usa o padrão) */
  exp_inicio: string | null;
  exp_fim: string | null;
  exp_dias: number[] | null;
  criado_em: string;
};

/** Colunas lidas pelo painel (sem o hash do token). */
export const COLUNAS_TABLET =
  "id,nome_acs,unidade,microarea,patrimonio,ativo,codigo_cadastro,codigo_expira_em,cadastrado_em," +
  "ultimo_contato,ultima_lat,ultima_lng,ultima_precisao,ultima_posicao_em,bateria,carregando,gps_ativo," +
  "pontos_na_fila,versao_app,modelo,exp_inicio,exp_fim,exp_dias,criado_em";

export type TipoComando = "foto" | "alarme" | "parar_alarme";
export type StatusComando = "pendente" | "entregue" | "concluido" | "recusado" | "expirado" | "cancelado";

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
};
