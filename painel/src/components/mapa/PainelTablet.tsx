'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Bell, BellOff, Camera, ExternalLink, History, Loader2, MapPinned, Route, ShieldCheck, TriangleAlert,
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
import { Aviso, Botao, Selo } from '@/components/ui';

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
        .eq('tablet_id', id).gte('quando', inicioDeHoje()).order('quando', { ascending: false }).limit(30);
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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-linha bg-white/95 px-3 py-2 backdrop-blur">
        <button type="button" onClick={onVoltar} className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-electric-cobalt hover:bg-lavender-mist">
          <ArrowLeft className="size-4" aria-hidden /> Todos os tablets
        </button>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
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

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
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
                {horaBR(tablet.ultima_posicao_em, true)} <span className="text-slate-gray">({tempoRelativo(tablet.ultima_posicao_em, agora)})</span>
                {tablet.ultima_precisao != null && <span className="text-slate-gray"> | ±{Math.round(tablet.ultima_precisao)} m</span>}
              </>
            ) : 'Nenhuma ainda'}
          </dd>
          <dt className="text-slate-gray">Último contato</dt>
          <dd>{tempoRelativo(tablet.ultimo_contato, agora)}</dd>
          <dt className="text-slate-gray">Bateria</dt>
          <dd>{tablet.bateria != null ? `${tablet.bateria}%${tablet.carregando ? ' (carregando)' : ''}` : '—'}</dd>
          <dt className="text-slate-gray">Localização</dt>
          <dd>{tablet.gps_ativo == null ? '—' : tablet.gps_ativo ? 'Ligada' : <span className="font-semibold text-danger">Desligada</span>}</dd>
          {!!tablet.pontos_na_fila && tablet.pontos_na_fila > 0 && (
            <>
              <dt className="text-slate-gray">Guardados</dt>
              <dd>{tablet.pontos_na_fila} pontos aguardando envio</dd>
            </>
          )}
          <dt className="text-slate-gray">Aparelho</dt>
          <dd className="truncate">{tablet.modelo ?? '—'}{tablet.versao_app && <span className="text-slate-gray"> | app {tablet.versao_app}</span>}</dd>
        </dl>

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

        <Secao icone={TriangleAlert} titulo="Ocorrências de hoje">
          {eventos.length === 0 ? <p className="text-sm text-slate-gray">Nenhuma ocorrência.</p> : (
            <ul className="space-y-1.5">
              {eventos.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                  <Selo texto={EVENTOS[e.tipo]?.rotulo ?? e.tipo} tom={EVENTOS[e.tipo]?.tom ?? 'neutro'} />
                  <span className="shrink-0 text-xs tabular-nums text-slate-gray">{horaBR(e.quando)}</span>
                </li>
              ))}
            </ul>
          )}
        </Secao>

        <Secao icone={Camera} titulo="Fotos">
          {fotos.length === 0 ? <p className="text-sm text-slate-gray">Nenhuma foto ainda.</p> : (
            <div className="grid grid-cols-3 gap-2">
              {fotos.map((f) => (
                <button key={f.id} type="button" onClick={() => setAmpliada(f)}
                  className="relative aspect-[3/4] overflow-hidden rounded-xl border border-linha bg-faint-gray">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.url && <img src={f.url} alt={`Foto de ${dataHoraBR(f.criado_em)}`} className="size-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 bg-ink-charcoal/60 py-0.5 text-center text-[10px] font-semibold text-white">
                    {horaBR(f.tirada_em ?? f.criado_em)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Secao>

        <Secao icone={History} titulo="Pedidos ao tablet">
          {comandos.length === 0 ? <p className="text-sm text-slate-gray">Nenhum pedido enviado.</p> : (
            <ul className="divide-y divide-linha">
              {comandos.map((c) => (
                <li key={c.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink-charcoal">{ROTULO_TIPO[c.tipo]}</span>
                    <Selo texto={ROTULO_STATUS[c.status]} tom={TOM_STATUS[c.status]} />
                  </div>
                  <p className="text-xs text-slate-gray">{dataHoraBR(c.criado_em)}{c.detalhe ? ` | ${c.detalhe}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
        </Secao>

        <p className="flex items-center gap-1.5 text-[11px] text-slate-gray">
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

function Secao({ icone: Icone, titulo, children }: { icone: typeof Camera; titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-linha pt-4">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink-charcoal">
        <Icone className="size-4 text-electric-cobalt" aria-hidden /> {titulo}
      </h3>
      {children}
    </section>
  );
}
