// =====================================================================
// tablet-api — única porta de entrada dos tablets
//
// Deploy:  supabase functions deploy tablet-api --no-verify-jwt
// (o tablet se autentica com o próprio token no header x-tablet-token)
//
// Ações (POST JSON, campo "acao"):
//   registrar       { codigo, versao?, modelo? }           -> { token, tablet, config }
//   sincronizar     { pontos[], bateria?, carregando?, ... } -> { comandos[], config, dentro_horario }
//   status_comando  { comando_id, status, detalhe? }
// Foto (POST multipart/form-data): foto, comando_id?, lat?, lng?, precisao?, tirada_em?
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

// Chave secreta nova (sb_secret_..., vem em SUPABASE_SECRET_KEYS como JSON);
// se o projeto ainda não tiver, usa a service_role antiga.
function chaveSecreta(): string {
  try {
    const chaves = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (chaves.default) return chaves.default;
  } catch { /* segue para a antiga */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

const sb = createClient(Deno.env.get("SUPABASE_URL")!, chaveSecreta(), {
  auth: { persistSession: false },
});

const MAX_PONTOS = 500;
const MAX_FOTO_BYTES = 6 * 1024 * 1024;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-tablet-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

function hex(bytes: Uint8Array) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(texto: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return hex(new Uint8Array(d));
}

function novoToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return hex(b);
}

// ---------------------------------------------------------------------
// Expediente
// ---------------------------------------------------------------------
type Config = {
  hora_inicio: string; // "07:00:00"
  hora_fim: string;
  dias: number[]; // 1=seg ... 7=dom
  intervalo_seg: number;
  fuso: string;
};

const CONFIG_PADRAO: Config = {
  hora_inicio: "07:00:00",
  hora_fim: "17:00:00",
  dias: [1, 2, 3, 4, 5],
  intervalo_seg: 30,
  fuso: "America/Sao_Paulo",
};

async function lerConfig(): Promise<Config> {
  const { data } = await sb
    .from("config")
    .select("hora_inicio,hora_fim,dias,intervalo_seg,fuso")
    .eq("id", 1)
    .maybeSingle();
  return (data as Config) ?? CONFIG_PADRAO;
}

type ExpedienteProprio = { exp_inicio: string | null; exp_fim: string | null; exp_dias: number[] | null };

/** Expediente do funcionário, se tiver um próprio; senão, o padrão. */
function configDo(base: Config, t: ExpedienteProprio): Config {
  if (t.exp_inicio && t.exp_fim && t.exp_dias?.length) {
    return { ...base, hora_inicio: t.exp_inicio, hora_fim: t.exp_fim, dias: t.exp_dias };
  }
  return base;
}

async function configDoTablet(t: ExpedienteProprio): Promise<Config> {
  return configDo(await lerConfig(), t);
}

const DIA_SEMANA: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function minutos(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

function dentroDoHorario(cfg: Config, quando: Date): boolean {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: cfg.fuso,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(quando);
  const pega = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia = DIA_SEMANA[pega("weekday")];
  const agora = (Number(pega("hour")) % 24) * 60 + Number(pega("minute"));
  return cfg.dias.includes(dia) && agora >= minutos(cfg.hora_inicio) && agora < minutos(cfg.hora_fim);
}

// ---------------------------------------------------------------------
// Autenticação do tablet
// ---------------------------------------------------------------------
type Tablet = ExpedienteProprio & { id: string; ultima_posicao_em: string | null };

async function autenticar(req: Request): Promise<Tablet | null> {
  const token = req.headers.get("x-tablet-token");
  if (!token || token.length < 32) return null;
  const { data } = await sb
    .from("tablets")
    .select("id, ativo, ultima_posicao_em, exp_inicio, exp_fim, exp_dias")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  if (!data || !data.ativo) return null;
  return {
    id: data.id,
    ultima_posicao_em: data.ultima_posicao_em,
    exp_inicio: data.exp_inicio,
    exp_fim: data.exp_fim,
    exp_dias: data.exp_dias,
  };
}

// ---------------------------------------------------------------------
// registrar: troca o código de 6 caracteres por um token
// ---------------------------------------------------------------------
async function registrar(corpo: Record<string, unknown>) {
  const codigo = String(corpo.codigo ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(codigo)) return json({ erro: "Código inválido. São 6 letras/números." }, 400);

  const { data: t } = await sb
    .from("tablets")
    .select("id, nome_acs, unidade, ativo, codigo_expira_em, exp_inicio, exp_fim, exp_dias")
    .eq("codigo_cadastro", codigo)
    .maybeSingle();

  if (!t || !t.ativo) return json({ erro: "Código não encontrado ou já usado." }, 404);
  if (t.codigo_expira_em && new Date(t.codigo_expira_em) < new Date()) {
    return json({ erro: "Código vencido. Gere um novo no painel." }, 410);
  }

  const token = novoToken();
  const agora = new Date().toISOString();
  const { error } = await sb
    .from("tablets")
    .update({
      token_hash: await sha256(token),
      codigo_cadastro: null,
      codigo_expira_em: null,
      cadastrado_em: agora,
      ultimo_contato: agora,
      versao_app: corpo.versao ? String(corpo.versao).slice(0, 30) : null,
      modelo: corpo.modelo ? String(corpo.modelo).slice(0, 80) : null,
    })
    .eq("id", t.id);
  if (error) throw error;

  return json({
    token,
    tablet: { id: t.id, nome_acs: t.nome_acs, unidade: t.unidade },
    config: await configDoTablet(t),
  });
}

// ---------------------------------------------------------------------
// sincronizar: recebe lote de pontos, devolve comandos pendentes
// ---------------------------------------------------------------------
type PontoBruto = { t?: number; lat?: number; lng?: number; acc?: number; alt?: number; vel?: number; dir?: number; off?: boolean };
type EventoBruto = { t?: number; tipo?: string; detalhe?: string };
const TIPOS_EVENTO = ["gps_desligado", "gps_ligado", "sem_internet", "internet_voltou", "permissao_removida", "app_iniciado"];

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function sincronizar(req: Request, corpo: Record<string, unknown>) {
  const tablet = await autenticar(req);
  if (!tablet) return json({ erro: "Tablet não autorizado." }, 401);

  const cfg = await configDoTablet(tablet);
  const agora = new Date();
  const limiteFuturo = agora.getTime() + 5 * 60_000;

  const brutos = (Array.isArray(corpo.pontos) ? corpo.pontos : []).slice(0, MAX_PONTOS) as PontoBruto[];
  const pontos = brutos
    .filter((p) =>
      num(p.lat) !== null && num(p.lng) !== null && num(p.t) !== null &&
      Math.abs(p.lat!) <= 90 && Math.abs(p.lng!) <= 180 &&
      !(p.lat === 0 && p.lng === 0) && p.t! <= limiteFuturo
    )
    // regra do expediente também no servidor: fora do horário, descarta
    .filter((p) => dentroDoHorario(cfg, new Date(p.t!)))
    .map((p) => ({
      tablet_id: tablet.id,
      lat: p.lat!,
      lng: p.lng!,
      precisao: num(p.acc),
      altitude: num(p.alt),
      velocidade: num(p.vel),
      direcao: num(p.dir),
      capturado_em: new Date(p.t!).toISOString(),
      sem_internet: p.off === true,
    }));

  if (pontos.length) {
    const { error } = await sb.from("localizacoes").insert(pontos);
    if (error) throw error;
  }

  // eventos (localização desligada, internet caiu...), só os do expediente
  const eventos = ((Array.isArray(corpo.eventos) ? corpo.eventos : []) as EventoBruto[])
    .slice(0, 200)
    .filter((e) => num(e.t) !== null && e.t! <= limiteFuturo && TIPOS_EVENTO.includes(String(e.tipo)))
    .filter((e) => dentroDoHorario(cfg, new Date(e.t!)))
    .map((e) => ({
      tablet_id: tablet.id,
      tipo: String(e.tipo),
      detalhe: e.detalhe ? String(e.detalhe).slice(0, 200) : null,
      quando: new Date(e.t!).toISOString(),
    }));
  if (eventos.length) {
    const { error } = await sb.from("eventos_tablet").insert(eventos);
    if (error) throw error;
  }

  // estado do tablet
  const estado: Record<string, unknown> = {
    ultimo_contato: agora.toISOString(),
    bateria: num(corpo.bateria),
    carregando: typeof corpo.carregando === "boolean" ? corpo.carregando : null,
    gps_ativo: typeof corpo.gps_ativo === "boolean" ? corpo.gps_ativo : null,
    pontos_na_fila: num(corpo.fila),
    protegido: typeof corpo.protegido === "boolean" ? corpo.protegido : null,
    versao_app: corpo.versao ? String(corpo.versao).slice(0, 30) : undefined,
  };
  const maisRecente = pontos.reduce<typeof pontos[number] | null>(
    (a, p) => (!a || p.capturado_em > a.capturado_em ? p : a),
    null,
  );
  if (maisRecente && (!tablet.ultima_posicao_em || new Date(maisRecente.capturado_em) > new Date(tablet.ultima_posicao_em))) {
    Object.assign(estado, {
      ultima_lat: maisRecente.lat,
      ultima_lng: maisRecente.lng,
      ultima_precisao: maisRecente.precisao,
      ultima_posicao_em: maisRecente.capturado_em,
    });
  }
  await sb.from("tablets").update(estado).eq("id", tablet.id);

  // comandos vencidos
  await sb
    .from("comandos")
    .update({ status: "expirado" })
    .eq("tablet_id", tablet.id)
    .in("status", ["pendente", "entregue"])
    .lt("expira_em", agora.toISOString());

  // comandos pendentes
  const dentro = dentroDoHorario(cfg, agora);
  const { data: pendentes } = await sb
    .from("comandos")
    .select("id, tipo")
    .eq("tablet_id", tablet.id)
    .eq("status", "pendente")
    .order("criado_em");

  const entregar: { id: string; tipo: string }[] = [];
  const recusar: string[] = [];
  for (const c of pendentes ?? []) {
    // foto só no expediente; alarme vale sempre (serve para achar tablet perdido)
    if (c.tipo === "foto" && !dentro) recusar.push(c.id);
    else entregar.push(c);
  }
  if (recusar.length) {
    await sb.from("comandos")
      .update({ status: "recusado", detalhe: "Fora do expediente", concluido_em: agora.toISOString() })
      .in("id", recusar);
  }
  if (entregar.length) {
    await sb.from("comandos")
      .update({ status: "entregue", entregue_em: agora.toISOString() })
      .in("id", entregar.map((c) => c.id));
  }

  return json({
    ok: true,
    recebidos: pontos.length,
    descartados: brutos.length - pontos.length,
    comandos: entregar,
    config: cfg,
    dentro_horario: dentro,
    servidor_em: agora.toISOString(),
  });
}

// ---------------------------------------------------------------------
// status_comando: tablet avisa que concluiu/recusou
// ---------------------------------------------------------------------
async function statusComando(req: Request, corpo: Record<string, unknown>) {
  const tablet = await autenticar(req);
  if (!tablet) return json({ erro: "Tablet não autorizado." }, 401);

  const status = String(corpo.status ?? "");
  if (!["concluido", "recusado"].includes(status)) return json({ erro: "Status inválido." }, 400);

  await sb
    .from("comandos")
    .update({
      status,
      detalhe: corpo.detalhe ? String(corpo.detalhe).slice(0, 200) : null,
      concluido_em: new Date().toISOString(),
    })
    .eq("id", String(corpo.comando_id ?? ""))
    .eq("tablet_id", tablet.id)
    .in("status", ["pendente", "entregue"]);

  return json({ ok: true });
}

// ---------------------------------------------------------------------
// foto (multipart)
// ---------------------------------------------------------------------
async function receberFoto(req: Request) {
  const tablet = await autenticar(req);
  if (!tablet) return json({ erro: "Tablet não autorizado." }, 401);

  const cfg = await configDoTablet(tablet);
  if (!dentroDoHorario(cfg, new Date())) return json({ erro: "Fora do expediente." }, 403);

  const form = await req.formData();
  const arquivo = form.get("foto");
  if (!(arquivo instanceof File)) return json({ erro: "Foto ausente." }, 400);
  if (arquivo.size > MAX_FOTO_BYTES) return json({ erro: "Foto muito grande." }, 413);

  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ erro: "A foto precisa ser JPEG." }, 415);

  const comandoId = (form.get("comando_id") as string | null) || null;
  if (comandoId) {
    const { data: c } = await sb
      .from("comandos").select("id").eq("id", comandoId).eq("tablet_id", tablet.id).eq("tipo", "foto").maybeSingle();
    if (!c) return json({ erro: "Pedido de foto não encontrado." }, 404);
  }

  const dia = new Date().toISOString().slice(0, 10);
  const caminho = `${tablet.id}/${dia}/${crypto.randomUUID()}.jpg`;
  const { error: erroUpload } = await sb.storage.from("fotos").upload(caminho, bytes, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (erroUpload) throw erroUpload;

  const f = (k: string) => {
    const v = form.get(k);
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const tiradaMs = f("tirada_em");

  await sb.from("fotos").insert({
    tablet_id: tablet.id,
    comando_id: comandoId,
    caminho,
    lat: f("lat"),
    lng: f("lng"),
    precisao: f("precisao"),
    tirada_em: tiradaMs ? new Date(tiradaMs).toISOString() : null,
  });

  if (comandoId) {
    await sb.from("comandos")
      .update({ status: "concluido", concluido_em: new Date().toISOString(), detalhe: null })
      .eq("id", comandoId)
      .in("status", ["pendente", "entregue"]);
  }

  // aproveita para apagar fotos vencidas (não atrapalha o envio se der erro)
  await apagarFotosVencidas().catch((e) => console.error("limpeza de fotos", e));

  return json({ ok: true, caminho });
}

// ---------------------------------------------------------------------
// Guarda das fotos: 90 dias. Apaga pelo Storage (arquivo) e depois a linha da tabela.
// Roda a cada foto recebida, até 50 fotos vencidas por vez.
// ---------------------------------------------------------------------
const DIAS_GUARDA_FOTOS = 90;

async function apagarFotosVencidas() {
  const limite = new Date(Date.now() - DIAS_GUARDA_FOTOS * 86_400_000).toISOString();
  const { data, error } = await sb.from("fotos").select("id, caminho").lt("criado_em", limite).order("criado_em").limit(50);
  if (error) throw error;
  if (!data?.length) return;
  const { error: erroStorage } = await sb.storage.from("fotos").remove(data.map((f) => f.caminho));
  if (erroStorage) throw erroStorage;
  const { error: erroTabela } = await sb.from("fotos").delete().in("id", data.map((f) => f.id));
  if (erroTabela) throw erroTabela;
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);

  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      return await receberFoto(req);
    }
    const corpo = await req.json().catch(() => ({}));
    switch (corpo.acao) {
      case "registrar":
        return await registrar(corpo);
      case "sincronizar":
        return await sincronizar(req, corpo);
      case "status_comando":
        return await statusComando(req, corpo);
      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ erro: "Erro interno." }, 500);
  }
});
