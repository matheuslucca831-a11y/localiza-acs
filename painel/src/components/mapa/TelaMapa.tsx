'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Battery, BatteryCharging, Hospital, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro, normalizar, tempoRelativo } from '@/lib/formato';
import {
  COLUNAS_TABLET, COLUNAS_UNIDADE, inicioDeHoje, situacao, type ChaveSituacao, type Config, type Ponto, type Tablet, type Unidade,
} from '@/lib/tablets';
import { Aviso, CampoBusca } from '@/components/ui';
import PainelTablet from './PainelTablet';

const Mapa = dynamic(() => import('./Mapa'), {
  ssr: false,
  loading: () => <div className="flex size-full items-center justify-center text-sm text-slate-gray">Carregando o mapa…</div>,
});

type Filtro = 'todos' | 'online' | 'alerta' | 'fora';
const FILTROS: [Filtro, string][] = [['todos', 'Todos'], ['online', 'Online'], ['alerta', 'Com alerta'], ['fora', 'Fora do horário']];
const ALERTA: ChaveSituacao[] = ['sem_gps', 'atraso', 'offline'];
/** De quanto em quanto tempo o mapa busca as posições */
const INTERVALO_MAPA_MS = 20_000;

export default function TelaMapa() {
  const supabase = useMemo(() => createClient(), []);
  const [tablets, setTablets] = useState<Tablet[] | null>(null);
  const [padrao, setPadrao] = useState<Config | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [trajeto, setTrajeto] = useState<Ponto[] | null>(null);
  const [carregandoTrajeto, setCarregandoTrajeto] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [mostrarUnidades, setMostrarUnidades] = useState(true);

  // relógio para "há X min" e online/offline
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);

  // carga inicial + atualização a cada 20 s.
  // O mapa pergunta ao banco em vez de "escutar" (tempo real): consultas não são cobradas por unidade no Supabase,
  // então o número de telas abertas não pesa no plano. Com a aba escondida, para de perguntar.
  useEffect(() => {
    let vivo = true;
    let ocupado = false;

    async function buscarTablets() {
      if (ocupado) return;
      ocupado = true;
      const { data, error } = await supabase.from('tablets').select(COLUNAS_TABLET).eq('ativo', true).order('nome_acs');
      ocupado = false;
      if (!vivo) return;
      if (error) { setErro(mensagemErro(error)); return; }
      setErro(null);
      setTablets((data as unknown as Tablet[]) ?? []);
    }

    buscarTablets();
    supabase.from('config').select('hora_inicio, hora_fim, dias, intervalo_seg, fuso').eq('id', 1).maybeSingle()
      .then(({ data }) => vivo && setPadrao((data as Config) ?? null));
    supabase.from('unidades').select(COLUNAS_UNIDADE).eq('ativa', true).order('nome')
      .then(({ data }) => vivo && setUnidades((data as Unidade[]) ?? []));

    const relogio = setInterval(() => {
      if (document.visibilityState === 'visible') buscarTablets();
    }, INTERVALO_MAPA_MS);
    const aoVoltar = () => { if (document.visibilityState === 'visible') buscarTablets(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      vivo = false;
      clearInterval(relogio);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [supabase]);

  const selecionado = tablets?.find((t) => t.id === selecionadoId) ?? null;

  function selecionar(id: string | null) {
    setSelecionadoId(id);
    setTrajeto(null);
  }

  // trajeto de hoje: só pela função do banco, que registra a consulta na auditoria
  const verTrajeto = useCallback(async () => {
    if (!selecionadoId) return;
    setCarregandoTrajeto(true);
    const { data, error } = await supabase.rpc('trajeto', { p_tablet: selecionadoId, p_desde: inicioDeHoje(padrao?.fuso) });
    setCarregandoTrajeto(false);
    if (error) return setErro(mensagemErro(error));
    setTrajeto((data as Ponto[]) ?? []);
  }, [supabase, selecionadoId, padrao?.fuso]);

  // posição nova do escolhido entra no fim do trajeto (sem consultar de novo)
  const ultimaPos = selecionado?.ultima_posicao_em;
  useEffect(() => {
    if (!trajeto || !selecionado || selecionado.ultima_lat == null || selecionado.ultima_lng == null || !ultimaPos) return;
    setTrajeto((r) => {
      if (!r || (r.length && r[r.length - 1].capturado_em >= ultimaPos)) return r;
      return [...r, { lat: selecionado.ultima_lat!, lng: selecionado.ultima_lng!, precisao: selecionado.ultima_precisao, capturado_em: ultimaPos, sem_internet: false }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimaPos]);

  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { todos: 0, online: 0, alerta: 0, fora: 0 };
    for (const t of tablets ?? []) {
      const k = situacao(t, padrao, agora).chave;
      c.todos++;
      if (k === 'online') c.online++;
      if (ALERTA.includes(k)) c.alerta++;
      if (k === 'fora') c.fora++;
    }
    return c;
  }, [tablets, padrao, agora]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return (tablets ?? []).filter((t) => {
      const k = situacao(t, padrao, agora).chave;
      const passa = filtro === 'todos' || (filtro === 'online' && k === 'online') || (filtro === 'alerta' && ALERTA.includes(k)) || (filtro === 'fora' && k === 'fora');
      return passa && (!q || normalizar(`${t.nome_acs} ${t.unidade} ${t.microarea} ${t.patrimonio}`).includes(q));
    });
  }, [tablets, padrao, agora, busca, filtro]);

  return (
    <div className="flex flex-col gap-0 lg:grid lg:h-[calc(100dvh-6rem)] lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-4">
      {/* Mapa: em cima no celular, à direita no computador */}
      <section className="mapa-caixa h-[45dvh] overflow-hidden border-b border-linha bg-white lg:order-2 lg:h-auto lg:rounded-2xl lg:border lg:shadow-[var(--shadow-subtle)]"
        aria-label="Mapa dos tablets">
        <div className="relative size-full">
          <Mapa tablets={tablets ?? []} padrao={padrao} agora={agora} selecionado={selecionado} trajeto={trajeto ?? []}
            unidades={unidades} mostrarUnidades={mostrarUnidades} onSelecionar={(id) => selecionar(id)} />
          {unidades.length > 0 && (
            <button type="button" onClick={() => setMostrarUnidades((v) => !v)} aria-pressed={mostrarUnidades}
              className={`absolute right-3 top-3 z-[1000] inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold shadow-md ${
                mostrarUnidades ? 'border-electric-cobalt bg-electric-cobalt text-white' : 'border-linha bg-white text-mid-graphite'}`}>
              <Hospital className="size-4" aria-hidden /> Unidades
            </button>
          )}
        </div>
      </section>

      <aside className="min-h-0 p-4 lg:order-1 lg:p-0">
        <div className="dock-card flex h-full min-h-0 flex-col overflow-hidden">
          {erro && <div className="p-3"><Aviso>{erro}</Aviso></div>}
          {selecionado ? (
            <PainelTablet tablet={selecionado} padrao={padrao} agora={agora} onVoltar={() => selecionar(null)}
              unidade={unidades.find((u) => u.id === selecionado.unidade_id) ?? null}
              trajeto={trajeto} carregandoTrajeto={carregandoTrajeto} onVerTrajeto={verTrajeto} onEsconderTrajeto={() => setTrajeto(null)} />
          ) : (
            <>
              <div className="space-y-3 border-b border-linha p-4">
                <div role="tablist" aria-label="Filtrar tablets" className="flex flex-wrap gap-1.5">
                  {FILTROS.map(([v, rotulo]) => (
                    <button key={v} role="tab" type="button" aria-selected={filtro === v} onClick={() => setFiltro(v)}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-all ${
                        filtro === v ? 'bg-electric-cobalt text-white' : 'border border-linha bg-white text-mid-graphite hover:bg-faint-gray'}`}>
                      {rotulo}
                      <span className={`rounded-full px-1.5 text-[10px] font-bold ${
                        filtro === v ? 'bg-white/25 text-white' : v === 'alerta' && contagem.alerta > 0 ? 'bg-danger-light text-danger' : 'bg-lavender-mist text-electric-cobalt'}`}>
                        {contagem[v]}
                      </span>
                    </button>
                  ))}
                </div>
                <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar funcionário, unidade, microárea" />
              </div>
              <ul className="min-h-0 flex-1 divide-y divide-linha overflow-y-auto">
                {!tablets && <li className="p-6 text-center text-sm text-slate-gray">Carregando…</li>}
                {tablets && filtrados.length === 0 && (
                  <li className="p-6 text-center text-sm text-slate-gray">{tablets.length ? 'Nenhum tablet neste filtro.' : 'Nenhum tablet cadastrado ainda.'}</li>
                )}
                {filtrados.map((t) => {
                  const s = situacao(t, padrao, agora);
                  return (
                    <li key={t.id}>
                      <button type="button" onClick={() => selecionar(t.id)}
                        className="flex min-h-[64px] w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-faint-gray">
                        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: s.cor }} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-ink-charcoal">{t.nome_acs}</span>
                            {t.protegido && <ShieldCheck className="size-3.5 shrink-0 text-electric-cobalt" aria-label="Modo protegido" />}
                          </span>
                          <span className="block truncate text-xs text-slate-gray">
                            {[t.unidade, t.microarea && `MA ${t.microarea}`].filter(Boolean).join(' | ') || 'Sem unidade'}
                          </span>
                          <span className="mt-0.5 block text-xs" style={{ color: s.cor }}>
                            {s.rotulo}
                            <span className="text-slate-gray">{t.ultima_posicao_em ? ` | posição ${tempoRelativo(t.ultima_posicao_em, agora)}` : ' | sem posição'}</span>
                          </span>
                        </span>
                        {t.bateria != null && (
                          <span className={`flex shrink-0 items-center gap-0.5 text-[11px] font-semibold ${t.bateria <= 15 && !t.carregando ? 'text-danger' : 'text-slate-gray'}`}>
                            {t.carregando ? <BatteryCharging className="size-3.5" aria-hidden /> : <Battery className="size-3.5" aria-hidden />}
                            {t.bateria}%
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
