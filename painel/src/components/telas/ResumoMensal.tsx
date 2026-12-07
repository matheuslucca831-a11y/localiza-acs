'use client';

import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Clock, Download, Footprints, MapPinOff, Route, WifiOff } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro, normalizar } from '@/lib/formato';
import Escolha from '@/components/Escolha';
import { Aviso, Botao, Cabecalho, CampoBusca, TabelaWrap, tdCls, thCls } from '@/components/ui';

type Linha = {
  tablet_id: string;
  nome_acs: string;
  unidade: string | null;
  dias_com_registro: number;
  pontos: number;
  horas_com_localizacao: number;
  horas_fora_da_unidade: number | null;
  km_percorridos: number;
  horas_sem_internet: number;
  vezes_gps_desligado: number;
  parcial: boolean;
};

const FUSO = 'America/Sao_Paulo';

/** Últimos 24 meses, do mais recente para o mais antigo ("2026-12-01") */
function meses() {
  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: FUSO }));
  return Array.from({ length: 24 }, (_, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const valor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    const nome = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return { valor, rotulo: nome.charAt(0).toUpperCase() + nome.slice(1), detalhe: i === 0 ? 'Mês em andamento' : undefined };
  });
}

const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));

/** 167.83 -> "167h50" */
function horas(h: number | null) {
  if (h == null) return '—';
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`;
}
const km = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
const pct = (parte: number | null, todo: number) => (parte == null || todo <= 0 ? null : Math.round((parte / todo) * 100));

export default function ResumoMensal() {
  const supabase = useMemo(() => createClient(), []);
  const opcoesMes = useMemo(meses, []);
  const [mes, setMes] = useState(opcoesMes[0].valor);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [unidade, setUnidade] = useState('');

  useEffect(() => {
    let vivo = true;
    setLinhas(null);
    setErro(null);
    supabase.rpc('resumo_mensal', { p_mes: mes }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setErro(mensagemErro(error)); setLinhas([]); return; }
      setLinhas(((data as Linha[]) ?? []).map((l) => ({
        ...l,
        horas_com_localizacao: num(l.horas_com_localizacao) ?? 0,
        horas_fora_da_unidade: num(l.horas_fora_da_unidade),
        km_percorridos: num(l.km_percorridos) ?? 0,
        horas_sem_internet: num(l.horas_sem_internet) ?? 0,
      })));
    });
    return () => { vivo = false; };
  }, [supabase, mes]);

  const unidades = useMemo(
    () => [...new Set((linhas ?? []).map((l) => l.unidade).filter((u): u is string => !!u))].sort().map((u) => ({ valor: u, rotulo: u })),
    [linhas],
  );
  const visiveis = useMemo(() => {
    const t = normalizar(busca.trim());
    return (linhas ?? []).filter((l) =>
      (!unidade || l.unidade === unidade) && (!t || normalizar(`${l.nome_acs} ${l.unidade ?? ''}`).includes(t)));
  }, [linhas, busca, unidade]);

  const parcial = linhas?.some((l) => l.parcial) ?? false;
  const nomeMes = opcoesMes.find((o) => o.valor === mes)?.rotulo ?? mes;
  const soma = (f: (l: Linha) => number | null) => visiveis.reduce((a, l) => a + (f(l) ?? 0), 0);
  const totalHoras = soma((l) => l.horas_com_localizacao);
  const totalFora = soma((l) => l.horas_fora_da_unidade);

  function baixarCsv() {
    const dec = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));
    const cab = ['Funcionário', 'Unidade', 'Dias com registro', 'Horas com localização', 'Horas fora da unidade', 'Km percorridos', 'Horas sem internet', 'Vezes GPS desligado'];
    const corpo = visiveis.map((l) => [l.nome_acs, l.unidade ?? '', l.dias_com_registro, dec(l.horas_com_localizacao), dec(l.horas_fora_da_unidade),
      dec(l.km_percorridos), dec(l.horas_sem_internet), l.vezes_gps_desligado]);
    const csv = [cab, ...corpo].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `resumo-mensal-${mes.slice(0, 7)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <Cabecalho titulo="Resumo mensal" icone={BarChart3}
        descricao="Totais por funcionário. O resumo continua guardado depois que o trajeto é apagado (90 dias).">
        <Escolha valor={mes} onChange={(v) => v && setMes(v)} opcoes={opcoesMes} placeholder="Digite o mês" className="w-56" rotulo="Mês" />
        <Botao variante="secundario" onClick={baixarCsv} disabled={!visiveis.length}>
          <Download className="size-4" aria-hidden /> Baixar planilha
        </Botao>
      </Cabecalho>

      {parcial && (
        <Aviso tom="info">{nomeMes} ainda está em andamento: os números são calculados agora e mudam até o fim do mês.</Aviso>
      )}
      {erro && <Aviso>{erro}</Aviso>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Total icone={Clock} rotulo="Horas com localização" valor={horas(totalHoras)} dica={`${visiveis.length} funcionário(s)`} />
        <Total icone={Footprints} rotulo="Fora da unidade" valor={horas(totalFora)}
          dica={pct(totalFora, totalHoras) != null ? `${pct(totalFora, totalHoras)}% do tempo com localização` : undefined} />
        <Total icone={Route} rotulo="Distância percorrida" valor={km(soma((l) => l.km_percorridos))} />
        <Total icone={WifiOff} rotulo="Tempo sem internet" valor={horas(soma((l) => l.horas_sem_internet))}
          dica={`${soma((l) => l.vezes_gps_desligado)} vez(es) com GPS desligado`} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar funcionário" className="sm:max-w-xs sm:flex-1" />
        <Escolha valor={unidade} onChange={setUnidade} opcoes={unidades} vazio="Todas as unidades" placeholder="Digite a unidade" className="sm:w-72" />
      </div>

      <TabelaWrap>
        <table className="w-full min-w-[860px] border-collapse">
          <thead>
            <tr>
              <th className={thCls}>Funcionário</th>
              <th className={`${thCls} text-right`}>Dias</th>
              <th className={`${thCls} text-right`}>Com localização</th>
              <th className={`${thCls} text-right`}>Fora da unidade</th>
              <th className={`${thCls} text-right`}>Distância</th>
              <th className={`${thCls} text-right`}>Sem internet</th>
              <th className={`${thCls} text-right`}>GPS desligado</th>
            </tr>
          </thead>
          <tbody>
            {!linhas && <tr><td colSpan={7} className={`${tdCls} text-slate-gray`}>Calculando…</td></tr>}
            {linhas && visiveis.length === 0 && (
              <tr><td colSpan={7} className={`${tdCls} py-8 text-center text-slate-gray`}>Nenhum registro neste mês.</td></tr>
            )}
            {visiveis.map((l) => {
              const p = pct(l.horas_fora_da_unidade, l.horas_com_localizacao);
              return (
                <tr key={l.tablet_id} className="hover:bg-faint-gray/60">
                  <td className={tdCls}>
                    <span className="font-semibold">{l.nome_acs}</span>
                    <span className="block text-xs text-slate-gray">{l.unidade ?? 'Sem unidade'}</span>
                  </td>
                  <td className={`${tdCls} text-right tabular-nums`}>{l.dias_com_registro}</td>
                  <td className={`${tdCls} text-right tabular-nums`}>{horas(l.horas_com_localizacao)}</td>
                  <td className={`${tdCls} text-right tabular-nums`}>
                    {l.horas_fora_da_unidade == null ? <span className="text-xs text-slate-gray" title="A unidade não tem posição no mapa">sem posição da unidade</span> : (
                      <>
                        {horas(l.horas_fora_da_unidade)}
                        {p != null && (
                          <span className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-gray">
                            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-linha">
                              <span className="block h-full rounded-full bg-electric-cobalt" style={{ width: `${Math.min(p, 100)}%` }} />
                            </span>
                            {p}%
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className={`${tdCls} text-right tabular-nums`}>{km(l.km_percorridos)}</td>
                  <td className={`${tdCls} text-right tabular-nums`}>{l.horas_sem_internet > 0 ? horas(l.horas_sem_internet) : '—'}</td>
                  <td className={`${tdCls} text-right tabular-nums`}>
                    {l.vezes_gps_desligado > 0
                      ? <span className="inline-flex items-center gap-1 font-semibold text-danger"><MapPinOff className="size-3.5" aria-hidden />{l.vezes_gps_desligado}</span>
                      : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaWrap>

      <p className="text-xs leading-relaxed text-slate-gray">
        <b>Como é calculado:</b> só entra o horário de expediente. &quot;Com localização&quot; soma o tempo em que o tablet mandou posição
        (intervalos de até 5 min). &quot;Fora da unidade&quot; é o tempo a mais de 200 m da unidade do funcionário. A distância usa um ponto
        a cada 2 min e ignora o GPS &quot;tremendo&quot; com o tablet parado e saltos acima de 120 km/h. Cada consulta fica registrada na auditoria.
      </p>
    </div>
  );
}

function Total({ icone: Icone, rotulo, valor, dica }: { icone: LucideIcon; rotulo: string; valor: string; dica?: string }) {
  return (
    <div className="dock-card p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-gray"><Icone className="size-4 text-electric-cobalt" aria-hidden /> {rotulo}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-ink-charcoal tabular-nums">{valor}</p>
      {dica && <p className="mt-0.5 text-xs text-slate-gray">{dica}</p>}
    </div>
  );
}
