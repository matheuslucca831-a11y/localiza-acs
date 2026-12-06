'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, FileSearch } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataHoraBR, hojeISO, mensagemErro, normalizar, somarDias } from '@/lib/formato';
import { DIAS } from '@/lib/tablets';
import { Aviso, Botao, Campo, CampoBusca, TabelaWrap, inputCls, tdCls, thCls } from '@/components/ui';
import Escolha from '@/components/Escolha';

type Registro = {
  id: number; criado_em: string; usuario_nome: string | null; acao: string; alvo_tipo: string | null; alvo_nome: string | null;
  detalhe: Record<string, unknown> | null;
};

const ROTULO_CAMPO: Record<string, string> = {
  nome: 'nome', papel: 'acesso', ativo: 'ativo', exigir_mfa: 'duas etapas', minutos_inatividade: 'minutos sem uso',
  nome_acs: 'funcionário', unidade: 'unidade', microarea: 'microárea', patrimonio: 'patrimônio',
  exp_inicio: 'início', exp_fim: 'fim', exp_dias: 'dias', hora_inicio: 'início', hora_fim: 'fim', dias: 'dias',
  intervalo_seg: 'intervalo (s)', desde: 'a partir de', apps_removidos: 'apps removidos',
};
const VALORES: Record<string, string> = { administrador: 'Administrador', coordenador: 'Coordenador' };

const fmt = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return 'vazio';
  if (v === true) return 'sim';
  if (v === false) return 'não';
  if (Array.isArray(v)) return v.every((x) => typeof x === 'number' && x >= 1 && x <= 7) ? v.map((x) => DIAS[x - 1]).join(', ') : v.join(', ');
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return dataHoraBR(t);
  return VALORES[t] ?? t;
};

/** Texto curto do detalhe (o que mudou, de quê para quê) */
function resumo(d: Record<string, unknown> | null) {
  if (!d) return '';
  return Object.entries(d).slice(0, 6).map(([k, v]) => {
    const nome = ROTULO_CAMPO[k] ?? k.replace(/_/g, ' ');
    if (v && typeof v === 'object' && !Array.isArray(v) && 'antes' in (v as object)) {
      const x = v as { antes: unknown; depois: unknown };
      return `${nome}: ${fmt(x.antes)} para ${fmt(x.depois)}`;
    }
    return `${nome}: ${fmt(v)}`;
  }).join(' | ');
}

function baixarCSV(nome: string, cabecalho: string[], linhas: (string | null)[][]) {
  const esc = (v: string | null) => `"${(v ?? '').replace(/"/g, '""')}"`;
  const texto = '﻿' + [cabecalho, ...linhas].map((l) => l.map(esc).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

const POR_PAGINA = 50;

export default function AdminAuditoria() {
  const supabase = useMemo(() => createClient(), []);
  const [de, setDe] = useState(somarDias(hojeISO(), -30));
  const [ate, setAte] = useState(hojeISO());
  const [busca, setBusca] = useState('');
  const [acao, setAcao] = useState('');
  const [dados, setDados] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  useEffect(() => {
    let vivo = true;
    setDados(null);
    supabase.from('auditoria').select('id, criado_em, usuario_nome, acao, alvo_tipo, alvo_nome, detalhe')
      .gte('criado_em', `${de}T00:00:00-03:00`).lte('criado_em', `${ate}T23:59:59-03:00`)
      .order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(5000)
      .then(({ data, error }) => {
        if (!vivo) return;
        setDados((data as Registro[]) ?? []);
        setErro(error ? mensagemErro(error) : null);
      });
    return () => { vivo = false; };
  }, [supabase, de, ate]);

  const acoes = useMemo(() => [...new Set((dados ?? []).map((r) => r.acao))].sort(), [dados]);
  const visiveis = useMemo(() => {
    const t = normalizar(busca);
    return (dados ?? []).filter((r) => (!acao || r.acao === acao)
      && (!t || normalizar(`${r.usuario_nome} ${r.acao} ${r.alvo_nome} ${resumo(r.detalhe)}`).includes(t)));
  }, [dados, busca, acao]);

  return (
    <div className="space-y-5">
      <div className="dock-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-electric-cobalt text-white shadow-xs"><FileSearch className="size-6" aria-hidden /></div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-ink-charcoal">Auditoria</h2>
            <p className="mt-0.5 text-xs text-slate-gray">
              Entradas no painel, consultas de trajeto, pedidos de foto, alarmes, cadastros e mudanças de expediente. Ninguém consegue apagar estes registros.
            </p>
          </div>
        </div>
        <Botao variante="secundario" className="shrink-0 whitespace-nowrap" disabled={!visiveis.length}
          onClick={() => baixarCSV(`auditoria-${de}-a-${ate}.csv`, ['Data e hora', 'Quem', 'Ação', 'Sobre', 'Detalhe'],
            visiveis.map((r) => [dataHoraBR(r.criado_em), r.usuario_nome, r.acao, r.alvo_nome, resumo(r.detalhe)]))}>
          <Download className="size-4" aria-hidden /> Baixar CSV
        </Botao>
      </div>

      <div className="dock-card grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-6">
        <Campo rotulo="Buscar" className="sm:col-span-2"><CampoBusca valor={busca} onChange={setBusca} placeholder="Pessoa, ação ou funcionário" /></Campo>
        <Campo rotulo="Ação" className="lg:col-span-2">
          <Escolha valor={acao} onChange={setAcao} vazio="Todas" rotulo="Ação" placeholder="Digite a ação" opcoes={acoes.map((a) => ({ valor: a, rotulo: a }))} />
        </Campo>
        <Campo rotulo="De"><input type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value || de)} className={inputCls} /></Campo>
        <Campo rotulo="Até"><input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value || ate)} className={inputCls} /></Campo>
      </div>

      {erro && <Aviso>{erro}</Aviso>}

      <ul className="space-y-2.5 md:hidden">
        {visiveis.slice(0, mostrar).map((r) => (
          <li key={r.id} className="dock-card space-y-1 p-4 text-sm">
            <p className="text-xs text-slate-gray">{dataHoraBR(r.criado_em)} | {r.usuario_nome ?? 'Sistema'}</p>
            <p className="font-semibold text-ink-charcoal">{r.acao}{r.alvo_nome ? `: ${r.alvo_nome}` : ''}</p>
            {r.detalhe && <p className="text-xs text-slate-gray">{resumo(r.detalhe)}</p>}
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <TabelaWrap>
          <table className="w-full text-sm">
            <thead>
              <tr><th className={thCls}>Data e hora</th><th className={thCls}>Quem</th><th className={thCls}>Ação</th><th className={thCls}>Sobre</th><th className={thCls}>Detalhe</th></tr>
            </thead>
            <tbody>
              {!dados && <tr><td colSpan={5} className={`${tdCls} text-slate-gray`}>Carregando…</td></tr>}
              {dados && visiveis.length === 0 && <tr><td colSpan={5} className={`${tdCls} py-8 text-center text-slate-gray`}>Nenhum registro no período.</td></tr>}
              {visiveis.slice(0, mostrar).map((r) => (
                <tr key={r.id} className="align-top hover:bg-faint-gray">
                  <td className={`${tdCls} whitespace-nowrap text-xs tabular-nums`}>{dataHoraBR(r.criado_em)}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{r.usuario_nome ?? 'Sistema'}</td>
                  <td className={`${tdCls} font-medium`}>{r.acao}</td>
                  <td className={tdCls}>{r.alvo_nome ?? ''}</td>
                  <td className={`${tdCls} max-w-md text-xs text-slate-gray`}>{resumo(r.detalhe)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaWrap>
      </div>
      {visiveis.length > mostrar && (
        <div className="flex justify-center">
          <Botao variante="secundario" onClick={() => setMostrar((m) => m + POR_PAGINA)}>Mostrar mais ({visiveis.length - mostrar} restantes)</Botao>
        </div>
      )}
    </div>
  );
}
