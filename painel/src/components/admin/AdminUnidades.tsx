'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Hospital, MapPin, Pencil, Plus, Power } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { mensagemErro, normalizar } from '@/lib/formato';
import { COLUNAS_UNIDADE, type Unidade } from '@/lib/tablets';
import Janela from '@/components/Janela';
import { mostrarRecado } from '@/components/Recado';
import { Aviso, Botao, Campo, CampoBusca, Selo, TabelaWrap, inputCls, tdCls, thCls } from '@/components/ui';

const SeletorPosicao = dynamic(() => import('./SeletorPosicao'), {
  ssr: false,
  loading: () => <div className="flex h-72 items-center justify-center rounded-2xl border border-linha text-sm text-slate-gray">Carregando o mapa…</div>,
});

type Formulario = { id: string | null; nome: string; telefone: string; endereco: string; lat: number | null; lng: number | null; posicao_conferida: boolean };
type Filtro = 'todas' | 'conferir' | 'conferidas' | 'inativas';

export default function AdminUnidades() {
  const supabase = useMemo(() => createClient(), []);
  const [lista, setLista] = useState<Unidade[] | null>(null);
  const [usoPorUnidade, setUsoPorUnidade] = useState<Record<string, number>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [versao, setVersao] = useState(0);
  const [form, setForm] = useState<Formulario | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.from('unidades').select(COLUNAS_UNIDADE).order('nome'),
      supabase.from('tablets').select('unidade_id').eq('ativo', true),
    ]).then(([u, t]) => {
      if (!vivo) return;
      setLista((u.data as Unidade[]) ?? []);
      const uso: Record<string, number> = {};
      for (const x of (t.data as { unidade_id: string | null }[]) ?? []) if (x.unidade_id) uso[x.unidade_id] = (uso[x.unidade_id] ?? 0) + 1;
      setUsoPorUnidade(uso);
      setErro(u.error ? mensagemErro(u.error) : null);
    });
    return () => { vivo = false; };
  }, [supabase, versao]);

  const contagem = useMemo(() => {
    const l = lista ?? [];
    return {
      todas: l.length,
      conferir: l.filter((u) => u.ativa && !u.posicao_conferida).length,
      conferidas: l.filter((u) => u.ativa && u.posicao_conferida).length,
      inativas: l.filter((u) => !u.ativa).length,
    };
  }, [lista]);

  const visiveis = useMemo(() => {
    const q = normalizar(busca);
    return (lista ?? []).filter((u) =>
      (filtro === 'todas' || (filtro === 'conferir' && u.ativa && !u.posicao_conferida)
        || (filtro === 'conferidas' && u.ativa && u.posicao_conferida) || (filtro === 'inativas' && !u.ativa))
      && (!q || normalizar(`${u.nome} ${u.endereco} ${u.telefone}`).includes(q)));
  }, [lista, busca, filtro]);

  async function alternarAtiva(u: Unidade) {
    const { error } = await supabase.from('unidades').update({ ativa: !u.ativa }).eq('id', u.id);
    if (error) return setErro(mensagemErro(error));
    mostrarRecado(u.ativa ? 'Unidade desativada.' : 'Unidade reativada.');
    setVersao((v) => v + 1);
  }

  return (
    <div className="space-y-5">
      <div className="dock-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-electric-cobalt text-white shadow-xs"><Hospital className="size-6" aria-hidden /></div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-ink-charcoal">Unidades de saúde</h2>
            <p className="mt-0.5 text-xs text-slate-gray">
              As posições vieram do OpenStreetMap pelo endereço e são aproximadas. Abra cada unidade, confira no mapa e clique no lugar certo.
            </p>
          </div>
        </div>
        <Botao className="shrink-0" onClick={() => setForm({ id: null, nome: '', telefone: '', endereco: '', lat: null, lng: null, posicao_conferida: false })}>
          <Plus className="size-4" aria-hidden /> Nova unidade
        </Botao>
      </div>

      <div className="dock-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar unidades">
          {([['todas', 'Todas'], ['conferir', 'Conferir posição'], ['conferidas', 'Conferidas'], ['inativas', 'Inativas']] as const).map(([v, r]) => (
            <button key={v} type="button" role="tab" aria-selected={filtro === v} onClick={() => setFiltro(v)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold ${
                filtro === v ? 'bg-electric-cobalt text-white' : 'border border-linha bg-white text-mid-graphite hover:bg-faint-gray'}`}>
              {r}
              <span className={`rounded-full px-1.5 text-[10px] font-bold ${filtro === v ? 'bg-white/25 text-white' : v === 'conferir' && contagem.conferir ? 'bg-warning-light text-warning' : 'bg-lavender-mist text-electric-cobalt'}`}>
                {contagem[v]}
              </span>
            </button>
          ))}
        </div>
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar unidade, endereço ou telefone" />
      </div>

      {erro && <Aviso>{erro}</Aviso>}

      <TabelaWrap>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={thCls}>Unidade</th>
              <th className={`${thCls} hidden md:table-cell`}>Telefone</th>
              <th className={thCls}>Posição</th>
              <th className={`${thCls} hidden sm:table-cell`}>Tablets</th>
              <th className={thCls}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {!lista && <tr><td colSpan={5} className={`${tdCls} text-slate-gray`}>Carregando…</td></tr>}
            {lista && visiveis.length === 0 && <tr><td colSpan={5} className={`${tdCls} py-8 text-center text-slate-gray`}>Nenhuma unidade neste filtro.</td></tr>}
            {visiveis.map((u) => (
              <tr key={u.id} className={`align-top hover:bg-faint-gray ${u.ativa ? '' : 'opacity-60'}`}>
                <td className={tdCls}>
                  <p className="font-semibold">{u.nome}</p>
                  <p className="text-xs text-slate-gray">{u.endereco ?? 'Sem endereço'}</p>
                </td>
                <td className={`${tdCls} hidden whitespace-nowrap text-xs md:table-cell`}>{u.telefone ?? '—'}</td>
                <td className={tdCls}>
                  {u.lat == null ? <Selo texto="Sem posição" tom="perigo" />
                    : u.posicao_conferida ? <Selo texto="Conferida" tom="sucesso" /> : <Selo texto="Aproximada" tom="atencao" />}
                </td>
                <td className={`${tdCls} hidden sm:table-cell`}>{usoPorUnidade[u.id] ?? 0}</td>
                <td className={`${tdCls} text-right`}>
                  <div className="flex justify-end gap-1">
                    <button type="button" title="Editar e conferir no mapa" aria-label={`Editar ${u.nome}`}
                      onClick={() => setForm({ id: u.id, nome: u.nome, telefone: u.telefone ?? '', endereco: u.endereco ?? '', lat: u.lat, lng: u.lng, posicao_conferida: u.posicao_conferida })}
                      className="flex size-9 items-center justify-center rounded-lg text-slate-gray hover:bg-white hover:text-electric-cobalt">
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <button type="button" title={u.ativa ? 'Desativar' : 'Reativar'} aria-label={u.ativa ? `Desativar ${u.nome}` : `Reativar ${u.nome}`}
                      onClick={() => alternarAtiva(u)}
                      className={`flex size-9 items-center justify-center rounded-lg text-slate-gray hover:bg-white ${u.ativa ? 'hover:text-danger' : 'hover:text-electric-cobalt'}`}>
                      <Power className="size-4" aria-hidden />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaWrap>

      <FormularioUnidade form={form} onFechar={() => setForm(null)}
        onSalvo={(nome) => { setForm(null); mostrarRecado(`${nome} salva.`); setVersao((v) => v + 1); }} />
    </div>
  );
}

function FormularioUnidade({ form, onFechar, onSalvo }: { form: Formulario | null; onFechar: () => void; onSalvo: (nome: string) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [f, setF] = useState<Formulario | null>(form);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { setF(form); setErro(null); }, [form]);

  async function salvar(conferir: boolean) {
    if (!f) return;
    if (f.nome.trim().length < 2) return setErro('Informe o nome da unidade.');
    setOcupado(true);
    setErro(null);
    const dados = {
      nome: f.nome.trim(), telefone: f.telefone.trim() || null, endereco: f.endereco.trim() || null,
      lat: f.lat, lng: f.lng, posicao_conferida: conferir && f.lat != null ? true : f.posicao_conferida,
    };
    const { error } = f.id ? await supabase.from('unidades').update(dados).eq('id', f.id) : await supabase.from('unidades').insert(dados);
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    onSalvo(dados.nome);
  }

  return (
    <Janela titulo={f?.id ? f.nome || 'Unidade' : 'Nova unidade'} subtitulo="Clique no mapa (ou arraste o marcador) no lugar exato da entrada da unidade."
      aberta={!!f} onFechar={onFechar}
      rodape={<>
        <Botao variante="discreto" onClick={onFechar}>Cancelar</Botao>
        <Botao variante="secundario" carregando={ocupado} onClick={() => salvar(false)}>Salvar</Botao>
        <Botao carregando={ocupado} disabled={f?.lat == null} onClick={() => salvar(true)}>
          <CheckCircle2 className="size-4" aria-hidden /> Posição conferida
        </Botao>
      </>}>
      {f && (
        <div className="space-y-4">
          <Campo rotulo="Nome"><input value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} className={inputCls} /></Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Telefone"><input value={f.telefone} maxLength={80} onChange={(e) => setF({ ...f, telefone: e.target.value })} className={inputCls} /></Campo>
            <Campo rotulo="Endereço"><input value={f.endereco} maxLength={200} onChange={(e) => setF({ ...f, endereco: e.target.value })} className={inputCls} /></Campo>
          </div>
          <SeletorPosicao lat={f.lat} lng={f.lng} onChange={(lat, lng) => setF({ ...f, lat, lng, posicao_conferida: false })} />
          <p className="flex items-center gap-1.5 text-xs text-slate-gray">
            <MapPin className="size-3.5" aria-hidden />
            {f.lat != null && f.lng != null ? `${f.lat.toFixed(6)}, ${f.lng.toFixed(6)}` : 'Sem posição: clique no mapa.'}
            {f.posicao_conferida ? ' | conferida' : ' | aproximada'}
          </p>
          {erro && <Aviso>{erro}</Aviso>}
        </div>
      )}
    </Janela>
  );
}
