'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro } from '@/lib/formato';
import { descreverExpediente, type Config } from '@/lib/tablets';
import { mostrarRecado } from '@/components/Recado';
import { Aviso, Botao, Campo, inputCls } from '@/components/ui';
import DiasSemana from './DiasSemana';

export default function AdminExpediente() {
  const supabase = useMemo(() => createClient(), []);
  const [c, setC] = useState<Config | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    supabase.from('config').select('hora_inicio, hora_fim, dias, intervalo_seg, fuso').eq('id', 1).maybeSingle()
      .then(({ data, error }) => {
        if (error) setErro(mensagemErro(error));
        if (data) setC({ ...(data as Config), hora_inicio: data.hora_inicio.slice(0, 5), hora_fim: data.hora_fim.slice(0, 5) });
      });
  }, [supabase]);

  async function salvar() {
    if (!c) return;
    if (!c.dias.length) return setErro('Marque pelo menos um dia.');
    if (c.hora_fim <= c.hora_inicio) return setErro('O fim precisa ser depois do início.');
    setOcupado(true);
    const { error } = await supabase.from('config')
      .update({ hora_inicio: c.hora_inicio, hora_fim: c.hora_fim, dias: c.dias, intervalo_seg: c.intervalo_seg }).eq('id', 1);
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setErro(null);
    mostrarRecado('Expediente padrão salvo. Os tablets recebem em até 1 minuto.');
  }

  if (!c) return <div className="dock-card p-10 text-center text-sm text-slate-gray">{erro ?? 'Carregando'}</div>;

  return (
    <div className="space-y-5">
      <div className="dock-card flex items-center gap-4 p-5 sm:p-6">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-electric-cobalt text-white shadow-xs"><CalendarClock className="size-6" aria-hidden /></div>
        <div>
          <h2 className="text-lg font-bold tracking-tight text-ink-charcoal">Expediente padrão</h2>
          <p className="mt-0.5 text-xs text-slate-gray">
            Vale para quem não tem expediente próprio (em Tablets). Fora do expediente o app desliga o GPS e o servidor descarta qualquer ponto.
          </p>
        </div>
      </div>

      <section className="dock-card space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Início"><input type="time" value={c.hora_inicio} onChange={(e) => setC({ ...c, hora_inicio: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Fim"><input type="time" value={c.hora_fim} onChange={(e) => setC({ ...c, hora_fim: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Intervalo entre pontos (segundos)" dica="Vale para todos. 30 s = mais preciso; 60 s = gasta menos bateria.">
            <input type="number" min={10} max={600} value={c.intervalo_seg}
              onChange={(e) => setC({ ...c, intervalo_seg: Math.min(600, Math.max(10, Number(e.target.value) || 30)) })} className={inputCls} />
          </Campo>
        </div>
        <Campo rotulo="Dias"><DiasSemana dias={c.dias} onChange={(dias) => setC({ ...c, dias })} /></Campo>
        <p className="text-sm text-slate-gray">Resumo: <b className="text-ink-charcoal">{descreverExpediente(c)}</b>, um ponto a cada {c.intervalo_seg} s.</p>
        {erro && <Aviso>{erro}</Aviso>}
        <div className="flex justify-end"><Botao carregando={ocupado} onClick={salvar}>Salvar expediente padrão</Botao></div>
      </section>
    </div>
  );
}
