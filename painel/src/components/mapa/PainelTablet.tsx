'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Battery, BatteryCharging, Bell, BellOff, Camera, Clock, ExternalLink, History, Images, Info, Loader2, MapPin,
  MapPinOff, MapPinned, Power, Route, ShieldAlert, ShieldCheck, Wifi, WifiOff, type LucideIcon,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataHoraBR, horaBR, mensagemErro, tempoRelativo } from '@/lib/formato';
import {
  EVENTOS, ROTULO_STATUS, ROTULO_TIPO, TOM_STATUS, configDoTablet, dentroDoHorario, descreverExpediente, distanciaMetros, inicioDeHoje,
  situacao, temExpedienteProprio, textoDistancia, type Comando, type Config, type Evento, type Foto, type Ponto, type Tablet,
  type TipoComando, type Unidade,
} from '@/lib/tablets';
import Janela from '@/components/Janela';
import { mostrarRecado } from '@/components/Recado';
import { Aviso, Botao, Selo, TONS, type Tom } from '@/components/ui';

type FotoComUrl = Foto & { url?: string };

type Props = {
  tablet: Tablet;
  unidade: Unidade | null;
  padrao: Config | null;
  agora: number;
  onVoltar: () => void;
  trajeto: Ponto[] | null;
  carregandoTrajeto: boolean;
  onVerTrajeto: () => void;
  onEsconderTrajeto: () => void;
};

export default function PainelTablet({ tablet, unidade, padrao, agora, onVoltar, trajeto, carregandoTrajeto, onVerTrajeto, onEsconderTrajeto }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [comandos, setComandos] = useState<Comando[]>([]);
  const [fotos, setFotos] = useState<FotoComUrl[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [enviando, setEnviando] = useState<TipoComando | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ampliada, setAmpliada] = useState<FotoComUrl | null>(null);
  const [aba, setAba] = useState<'historico' | 'fotos' | 'dados'>('historico');

  // comandos, fotos e ocorrências do tablet, em tempo real
  useEffect(() => {
    let vivo = true;
    const id = tablet.id;

    async function carregarComandos() {
      const { data } = await supabase.from('comandos').select('*').eq('tablet_id', id).order('criado_em', { ascending: false }).limit(15);
      if (vivo) setComandos((data as Comando[]) ?? []);
    }
    async function carregarEventos() {
      const { data } = await supabase.from('eventos_tablet').select('id, tablet_id, tipo, detalhe, quando')
        .eq('tablet_id', id).gte('quando', new Date(Date.now() - 7 * 86_400_000).toISOString()).order('quando', { ascending: false }).limit(60);
      if (vivo) setEventos((data as Evento[]) ?? []);
    }
    async function carregarFotos() {
      const { data } = await supabase.from('fotos').select('*').eq('tablet_id', id).order('criado_em', { ascending: false }).limit(9);
      const lista = (data as Foto[]) ?? [];
      if (!lista.length) { if (vivo) setFotos([]); return; }
      const { data: urls } = await supabase.storage.from('fotos').createSignedUrls(lista.map((f) => f.caminho), 600);
      const porCaminho = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
      if (vivo) setFotos(lista.map((f) => ({ ...f, url: porCaminho.get(f.caminho) ?? undefined })));
    }

    carregarComandos();
    carregarEventos();
    carregarFotos();
    const canal = supabase.channel(`tablet-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comandos', filter: `tablet_id=eq.${id}` }, carregarComandos)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'fotos', filter: `tablet_id=eq.${id}` }, carregarFotos)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'eventos_tablet', filter: `tablet_id=eq.${id}` }, carregarEventos)
      .subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, [supabase, tablet.id]);

  async function enviar(tipo: TipoComando) {
    setEnviando(tipo);
    setErro(null);
    const { error } = await supabase.from('comandos').insert({ tablet_id: tablet.id, tipo });
    setEnviando(null);
    if (error) return setErro(mensagemErro(error));
    mostrarRecado(tipo === 'foto' ? 'Pedido de foto enviado. O tablet recebe em até 30 s.'
      : tipo === 'alarme' ? 'Alarme enviado. O tablet toca em até 30 s.' : 'Pedido para parar o alarme enviado.');
  }

  async function cancelar(c: Comando) {
    const { error } = await supabase.from('comandos')
      .update({ status: 'cancelado', detalhe: 'Cancelado pelo painel', concluido_em: new Date().toISOString() })
      .eq('id', c.id).in('status', ['pendente', 'entregue']);
    if (error) return setErro(mensagemErro(error));
    mostrarRecado('Pedido cancelado. Já dá para pedir outra foto.');
  }

  const s = situacao(tablet, padrao, agora);
  const expediente = configDoTablet(tablet, padrao);
  const noExpediente = dentroDoHorario(expediente, new Date(agora));
  const pedidoAberto = comandos.find((c) => c.tipo === 'foto' && (c.status === 'pendente' || c.status === 'entregue'));
  const ultimoAlarme = comandos.find((c) => c.tipo === 'alarme');
  const alarmeTocando = ultimoAlarme?.status === 'pendente' || ultimoAlarme?.status === 'entregue';
  const temPosicao = tablet.ultima_lat != null && tablet.ultima_lng != null;
  const pontosSemInternet = trajeto?.filter((p) => p.sem_internet).length ?? 0;
  const distancia = unidade?.lat != null && unidade.lng != null && temPosicao
    ? distanciaMetros(unidade.lat, unidade.lng, tablet.ultima_lat!, tablet.ultima_lng!) : null;

  const linha = useMemo(() => montarLinhaDoTempo(eventos, comandos, fotos), [eventos, comandos, fotos]);
  const ocorrenciasHoje = eventos.filter((e) => new Date(e.quando) >= new Date(inicioDeHoje())).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-linha bg-white/95 px-3 py-2 backdrop-blur">
        <button type="button" onClick={onVoltar} className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-electric-cobalt hover:bg-lavender-mist">
          <ArrowLeft className="size-4" aria-hidden /> Todos os tablets
        </button>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {/* Quem é */}
        <div>
          <h2 className="text-xl font-bold tracking-tight text-ink-charcoal">{tablet.nome_acs}</h2>
          <p className="text-sm text-slate-gray">
            {[tablet.unidade, tablet.microarea && `Microárea ${tablet.microarea}`, tablet.patrimonio && `Pat. ${tablet.patrimonio}`].filter(Boolean).join(' | ') || 'Sem unidade'}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Selo texto={s.rotulo} tom={s.tom} />
            {tablet.protegido && <Selo texto="Modo protegido" tom="info" />}
          </div>
        </div>

        {s.chave === 'sem_gps' && (
          <Aviso>A localização do tablet está desligada. O funcionário recebeu um aviso para religar.</Aviso>
        )}
        {(s.chave === 'offline' || s.chave === 'atraso') && (
          <Aviso tom="atencao">
            O tablet está sem internet. Ele continua guardando a localização e envia tudo quando a conexão voltar.
          </Aviso>
        )}

        {/* Agora: três números principais */}
        <div className="grid grid-cols-3 gap-2">
          <Indicador icone={Clock} rotulo="Posição" valor={temPosicao ? tempoRelativo(tablet.ultima_posicao_em, agora) : '—'}
            dica={temPosicao ? horaBR(tablet.ultima_posicao_em) : 'Nenhuma ainda'} />
          <Indicador icone={tablet.carregando ? BatteryCharging : Battery} rotulo="Bateria"
            valor={tablet.bateria != null ? `${tablet.bateria}%` : '—'} dica={tablet.carregando ? 'Carregando' : undefined}
            alerta={tablet.bateria != null && tablet.bateria <= 15 && !tablet.carregando} />
          <Indicador icone={tablet.gps_ativo === false ? MapPinOff : MapPin} rotulo="Localização"
            valor={tablet.gps_ativo == null ? '—' : tablet.gps_ativo ? 'Ligada' : 'Desligada'}
            dica={tablet.ultima_precisao != null ? `±${Math.round(tablet.ultima_precisao)} m` : undefined}
            alerta={tablet.gps_ativo === false} />
        </div>

        {/* Ações */}
        <div className="grid grid-cols-2 gap-2">
          <Botao carregando={enviando === 'foto'} disabled={!!pedidoAberto || !noExpediente || !tablet.cadastrado_em}
            title={!noExpediente ? 'Pedido de foto só no expediente' : pedidoAberto ? 'Já existe um pedido em andamento' : undefined}
            onClick={() => enviar('foto')}>
            <Camera className="size-4" aria-hidden /> Pedir foto
          </Botao>
          {alarmeTocando ? (
            <Botao variante="perigo" carregando={enviando === 'parar_alarme'} onClick={() => enviar('parar_alarme')}>
              <BellOff className="size-4" aria-hidden /> Parar alarme
            </Botao>
          ) : (
            <Botao variante="perigo" carregando={enviando === 'alarme'} disabled={!tablet.cadastrado_em}
              onClick={() => window.confirm(`Tocar o alarme no tablet de ${tablet.nome_acs}? Ele toca no volume máximo por até 3 minutos.`) && enviar('alarme')}>
              <Bell className="size-4" aria-hidden /> Tocar alarme
            </Botao>
          )}
          {trajeto ? (
            <Botao variante="secundario" onClick={onEsconderTrajeto}><Route className="size-4" aria-hidden /> Ocultar trajeto</Botao>
          ) : (
            <Botao variante="secundario" carregando={carregandoTrajeto} onClick={onVerTrajeto}><Route className="size-4" aria-hidden /> Trajeto de hoje</Botao>
          )}
          {temPosicao ? (
            <a href={`https://www.google.com/maps?q=${tablet.ultima_lat},${tablet.ultima_lng}`} target="_blank" rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-linha bg-white px-4 text-sm font-medium text-ink-charcoal hover:bg-faint-gray">
              <ExternalLink className="size-4" aria-hidden /> Google Maps
            </a>
          ) : <span />}
        </div>

        {pedidoAberto && (
          <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-warning-light px-3 py-2 text-xs text-warning">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Aguardando a foto ({ROTULO_STATUS[pedidoAberto.status].toLowerCase()}, pedida às {horaBR(pedidoAberto.criado_em)}).
            <button type="button" className="font-semibold underline" onClick={() => cancelar(pedidoAberto)}>Cancelar pedido</button>
          </p>
        )}
        {!noExpediente && <p className="text-xs text-slate-gray">Fora do expediente não dá para pedir foto. O alarme continua disponível para achar tablet perdido.</p>}
        {trajeto && (
          <p className="text-xs text-slate-gray">
            Trajeto de hoje: {trajeto.length} pontos
            {pontosSemInternet > 0 && <> | <span className="font-semibold text-warning">{pontosSemInternet} guardados sem internet</span> (tracejado laranja)</>}.
            A consulta foi registrada na auditoria.
          </p>
        )}
        {erro && <Aviso>{erro}</Aviso>}

        {/* Abas */}
        <div role="tablist" aria-label="Informações do tablet" className="grid grid-cols-3 gap-1 rounded-full border border-linha bg-faint-gray p-1">
          {([['historico', 'Histórico', History, ocorrenciasHoje], ['fotos', 'Fotos', Images, fotos.length], ['dados', 'Dados', Info, 0]] as const).map(([v, r, Icone, n]) => (
            <button key={v} role="tab" type="button" aria-selected={aba === v} onClick={() => setAba(v)}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all ${
                aba === v ? 'bg-electric-cobalt text-white shadow-xs' : 'text-mid-graphite hover:bg-white hover:text-ink-charcoal'}`}>
              <Icone className="size-4" aria-hidden /> {r}
              {n > 0 && <span className={`rounded-full px-1.5 text-[10px] font-bold ${aba === v ? 'bg-white/25' : 'bg-lavender-mist text-electric-cobalt'}`}>{n}</span>}
            </button>
          ))}
        </div>

        {aba === 'historico' && (
          linha.length === 0 ? <p className="text-sm text-slate-gray">Nada registrado nos últimos 7 dias.</p> : (
            <div className="space-y-4">
              {linha.map((dia) => (
                <section key={dia.chave}>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-gray">{dia.rotulo}</h3>
                  <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-linha">
                    {dia.itens.map((it) => {
                      const Icone = it.icone;
                      return (
                        <li key={it.chave} className="relative flex gap-3">
                          <span className={`relative z-[1] flex size-8 shrink-0 items-center justify-center rounded-full border ${TONS[it.tom].caixa}`}>
                            <Icone className="size-4" aria-hidden />
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold leading-snug text-ink-charcoal">{it.titulo}</p>
                              <span className="shrink-0 text-xs tabular-nums text-slate-gray">{horaBR(it.quando)}</span>
                            </div>
                            {(it.selo || it.detalhe) && (
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                {it.selo && <Selo texto={it.selo.texto} tom={it.selo.tom} />}
                                {it.detalhe && <span className="text-xs text-slate-gray">{it.detalhe}</span>}
                              </div>
                            )}
                            {it.foto?.url && (
                              <button type="button" onClick={() => setAmpliada(it.foto!)}
                                className="mt-2 block h-24 w-[72px] overflow-hidden rounded-lg border border-linha bg-faint-gray">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={it.foto.url} alt={`Foto de ${dataHoraBR(it.foto.criado_em)}`} className="size-full object-cover" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
            </div>
          )
        )}

        {aba === 'fotos' && (
          fotos.length === 0 ? <p className="text-sm text-slate-gray">Nenhuma foto ainda.</p> : (
            <div className="grid grid-cols-3 gap-2">
              {fotos.map((f) => (
                <button key={f.id} type="button" onClick={() => setAmpliada(f)}
                  className="relative aspect-[3/4] overflow-hidden rounded-xl border border-linha bg-faint-gray">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.url && <img src={f.url} alt={`Foto de ${dataHoraBR(f.criado_em)}`} className="size-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 bg-ink-charcoal/60 py-0.5 text-center text-[10px] font-semibold text-white">
                    {rotuloDia(f.tirada_em ?? f.criado_em)} {horaBR(f.tirada_em ?? f.criado_em)}
                  </span>
                </button>
              ))}
            </div>
          )
        )}

        {aba === 'dados' && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
            <dt className="text-slate-gray">Unidade</dt>
            <dd>
              {unidade ? (
                <>
                  {unidade.nome}
                  {unidade.telefone && <span className="block text-xs text-slate-gray">{unidade.telefone}</span>}
                  {distancia != null && (
                    <span className="block text-xs text-slate-gray">
                      Está a <b className="text-ink-charcoal">{textoDistancia(distancia)}</b> da unidade
                      {!unidade.posicao_conferida && ' (posição da unidade aproximada)'}
                    </span>
                  )}
                </>
              ) : <span className="text-slate-gray">{tablet.unidade ? `${tablet.unidade} (sem vínculo com o cadastro)` : 'Não vinculada'}</span>}
            </dd>
            <dt className="text-slate-gray">Expediente</dt>
            <dd>{descreverExpediente(expediente)} <span className="text-slate-gray">({temExpedienteProprio(tablet) ? 'próprio' : 'padrão'})</span></dd>
            <dt className="text-slate-gray">Última posição</dt>
            <dd>
              {temPosicao ? (
                <>
                  {horaBR(tablet.ultima_posicao_em, true)}
                  {tablet.ultima_precisao != null && <span className="text-slate-gray"> | margem de ±{Math.round(tablet.ultima_precisao)} m</span>}
                </>
              ) : 'Nenhuma ainda'}
            </dd>
            <dt className="text-slate-gray">Último contato</dt>
            <dd>{tempoRelativo(tablet.ultimo_contato, agora)}</dd>
            {!!tablet.pontos_na_fila && tablet.pontos_na_fila > 0 && (
              <>
                <dt className="text-slate-gray">Guardados</dt>
                <dd>{tablet.pontos_na_fila} pontos aguardando envio</dd>
              </>
            )}
            <dt className="text-slate-gray">Aparelho</dt>
            <dd className="truncate">{tablet.modelo ?? '—'}</dd>
            <dt className="text-slate-gray">Versão do app</dt>
            <dd>{tablet.versao_app ?? '—'}</dd>
          </dl>
        )}

        <p className="flex items-center gap-1.5 border-t border-linha pt-3 text-[11px] text-slate-gray">
          <ShieldCheck className="size-3.5" aria-hidden /> Pedidos de foto, alarmes e consultas de trajeto ficam registrados na auditoria.
        </p>
      </div>

      <Janela titulo={`Foto de ${tablet.nome_acs}`} subtitulo={ampliada ? dataHoraBR(ampliada.tirada_em ?? ampliada.criado_em) : undefined}
        aberta={!!ampliada} onFechar={() => setAmpliada(null)}
        rodape={ampliada?.lat != null && ampliada.lng != null ? (
          <a href={`https://www.google.com/maps?q=${ampliada.lat},${ampliada.lng}`} target="_blank" rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-linha px-4 text-sm font-medium hover:bg-faint-gray">
            <MapPinned className="size-4" aria-hidden /> Local da foto{ampliada.precisao != null ? ` (±${Math.round(ampliada.precisao)} m)` : ''}
          </a>
        ) : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {ampliada?.url && <img src={ampliada.url} alt="Foto ampliada" className="mx-auto max-h-[70vh] rounded-xl" />}
      </Janela>
    </div>
  );
}

// ---------------------------------------------------------------- partes

function Indicador({ icone: Icone, rotulo, valor, dica, alerta }: {
  icone: LucideIcon; rotulo: string; valor: string; dica?: string; alerta?: boolean;
}) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${alerta ? 'border-danger/25 bg-danger-light' : 'border-linha bg-faint-gray/60'}`}>
      <p className={`flex items-center gap-1 text-[11px] font-semibold ${alerta ? 'text-danger' : 'text-slate-gray'}`}>
        <Icone className="size-3.5" aria-hidden /> {rotulo}
      </p>
      <p className={`mt-0.5 truncate text-sm font-bold ${alerta ? 'text-danger' : 'text-ink-charcoal'}`}>{valor}</p>
      {dica && <p className="truncate text-[11px] text-slate-gray">{dica}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- linha do tempo

type ItemLinha = {
  chave: string;
  quando: string;
  titulo: string;
  icone: LucideIcon;
  tom: Tom;
  selo?: { texto: string; tom: Tom };
  detalhe?: string | null;
  foto?: FotoComUrl;
};

const ICONE_EVENTO: Record<string, LucideIcon> = {
  gps_desligado: MapPinOff,
  gps_ligado: MapPin,
  sem_internet: WifiOff,
  internet_voltou: Wifi,
  permissao_removida: ShieldAlert,
  app_iniciado: Power,
};
const ICONE_COMANDO: Record<TipoComando, LucideIcon> = { foto: Camera, alarme: Bell, parar_alarme: BellOff };

const FUSO = 'America/Sao_Paulo';
const diaDe = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: FUSO });

function rotuloDia(iso: string) {
  const hoje = diaDe(new Date().toISOString());
  const ontem = diaDe(new Date(Date.now() - 86_400_000).toISOString());
  const d = diaDe(iso);
  if (d === hoje) return 'Hoje';
  if (d === ontem) return 'Ontem';
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit' });
}

/** Junta ocorrências, pedidos e fotos numa lista só, do mais novo para o mais antigo, separada por dia. */
function montarLinhaDoTempo(eventos: Evento[], comandos: Comando[], fotos: FotoComUrl[]) {
  const fotoDoPedido = new Map(fotos.filter((f) => f.comando_id).map((f) => [f.comando_id!, f]));
  const itens: ItemLinha[] = [
    ...eventos.map((e): ItemLinha => ({
      chave: `e${e.id}`, quando: e.quando, titulo: EVENTOS[e.tipo]?.rotulo ?? e.tipo,
      icone: ICONE_EVENTO[e.tipo] ?? Info, tom: EVENTOS[e.tipo]?.tom ?? 'neutro', detalhe: e.detalhe,
    })),
    ...comandos.map((c): ItemLinha => ({
      chave: `c${c.id}`, quando: c.criado_em, titulo: ROTULO_TIPO[c.tipo], icone: ICONE_COMANDO[c.tipo],
      tom: TOM_STATUS[c.status], selo: { texto: ROTULO_STATUS[c.status], tom: TOM_STATUS[c.status] }, detalhe: c.detalhe,
      foto: fotoDoPedido.get(c.id),
    })),
    // fotos que não vieram de um pedido listado acima
    ...fotos.filter((f) => !f.comando_id || !comandos.some((c) => c.id === f.comando_id)).map((f): ItemLinha => ({
      chave: `f${f.id}`, quando: f.tirada_em ?? f.criado_em, titulo: 'Foto recebida', icone: Images, tom: 'sucesso', foto: f,
    })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));

  const dias: { chave: string; rotulo: string; itens: ItemLinha[] }[] = [];
  for (const it of itens) {
    const chave = diaDe(it.quando);
    let dia = dias.find((d) => d.chave === chave);
    if (!dia) dias.push(dia = { chave, rotulo: rotuloDia(it.quando), itens: [] });
    dia.itens.push(it);
  }
  return dias;
}
