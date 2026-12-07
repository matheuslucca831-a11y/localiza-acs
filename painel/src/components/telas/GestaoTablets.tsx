'use client';

import { useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, ShieldCheck, Tablet as IconeTablet } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataHoraBR, mensagemErro, normalizar } from '@/lib/formato';
import {
  COLUNAS_TABLET, COLUNAS_UNIDADE, configDoTablet, descreverExpediente, formatarCodigo, gerarCodigo, temExpedienteProprio, type Config, type Tablet,
  type Unidade,
} from '@/lib/tablets';
import Escolha from '@/components/Escolha';
import Janela from '@/components/Janela';
import { mostrarRecado } from '@/components/Recado';
import DiasSemana from '@/components/admin/DiasSemana';
import { Aviso, Botao, Cabecalho, Campo, CampoBusca, Selo, TabelaWrap, inputCls, tdCls, thCls } from '@/components/ui';

const VALIDADE_CODIGO_H = 24;

type Expediente = { proprio: boolean; inicio: string; fim: string; dias: number[] };
type Formulario = { id: string | null; nome: string; unidadeId: string; microarea: string; patrimonio: string; exp: Expediente };

function expedienteDe(t: Tablet | null, padrao: Config | null): Expediente {
  if (t && temExpedienteProprio(t)) return { proprio: true, inicio: t.exp_inicio!.slice(0, 5), fim: t.exp_fim!.slice(0, 5), dias: [...t.exp_dias!] };
  return {
    proprio: false,
    inicio: padrao?.hora_inicio.slice(0, 5) ?? '07:00',
    fim: padrao?.hora_fim.slice(0, 5) ?? '17:00',
    dias: padrao ? [...padrao.dias] : [1, 2, 3, 4, 5],
  };
}

const colunasExpediente = (e: Expediente) => e.proprio
  ? { exp_inicio: e.inicio, exp_fim: e.fim, exp_dias: [...e.dias].sort((a, b) => a - b) }
  : { exp_inicio: null, exp_fim: null, exp_dias: null };

export default function GestaoTablets() {
  const supabase = useMemo(() => createClient(), []);
  const [tablets, setTablets] = useState<Tablet[] | null>(null);
  const [listaUnidades, setListaUnidades] = useState<Unidade[]>([]);
  const [padrao, setPadrao] = useState<Config | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [versao, setVersao] = useState(0);
  const [form, setForm] = useState<Formulario | null>(null);
  const [codigo, setCodigo] = useState<{ nome: string; codigo: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.from('tablets').select(COLUNAS_TABLET).order('nome_acs'),
      supabase.from('config').select('hora_inicio, hora_fim, dias, intervalo_seg, fuso').eq('id', 1).maybeSingle(),
      supabase.from('unidades').select(COLUNAS_UNIDADE).order('nome'),
    ]).then(([t, c, u]) => {
      if (!vivo) return;
      setListaUnidades((u.data as Unidade[]) ?? []);
      setTablets((t.data as unknown as Tablet[]) ?? []);
      setPadrao((c.data as Config) ?? null);
      setErro(t.error ? mensagemErro(t.error) : null);
    });
    return () => { vivo = false; };
  }, [supabase, versao]);

  const unidades = useMemo(
    () => listaUnidades.filter((u) => u.ativa).map((u) => ({ valor: u.id, rotulo: u.nome, detalhe: u.endereco ?? undefined })),
    [listaUnidades],
  );
  const visiveis = useMemo(() => {
    const q = normalizar(busca);
    return (tablets ?? []).filter((t) => !q || normalizar(`${t.nome_acs} ${t.unidade} ${t.microarea} ${t.patrimonio}`).includes(q));
  }, [tablets, busca]);

  async function novoCodigo(t: Tablet) {
    if (t.cadastrado_em && !window.confirm(`Gerar um novo código para ${t.nome_acs}? O tablet atual será desconectado e precisará ser cadastrado de novo.`)) return;
    const c = gerarCodigo();
    const { error } = await supabase.from('tablets').update({
      codigo_cadastro: c, codigo_expira_em: new Date(Date.now() + VALIDADE_CODIGO_H * 3600_000).toISOString(), token_hash: null, cadastrado_em: null,
    }).eq('id', t.id);
    if (error) return setErro(mensagemErro(error));
    setCodigo({ nome: t.nome_acs, codigo: c });
    setVersao((v) => v + 1);
  }

  async function alternarAtivo(t: Tablet) {
    if (t.ativo && !window.confirm(`Desativar o tablet de ${t.nome_acs}? Ele para de enviar localização.`)) return;
    const { error } = await supabase.from('tablets').update({ ativo: !t.ativo }).eq('id', t.id);
    if (error) return setErro(mensagemErro(error));
    mostrarRecado(t.ativo ? 'Tablet desativado.' : 'Tablet reativado.');
    setVersao((v) => v + 1);
  }

  return (
    <div className="w-full space-y-6">
      <Cabecalho icone={IconeTablet} titulo="Tablets" descricao="Cadastro dos tablets, código para o app e expediente de cada funcionário.">
        <Botao onClick={() => setForm({ id: null, nome: '', unidadeId: '', microarea: '', patrimonio: '', exp: expedienteDe(null, padrao) })}>
          <Plus className="size-4" aria-hidden /> Novo tablet
        </Botao>
      </Cabecalho>

      {codigo && (
        <div className="dock-card border-electric-cobalt/30 bg-lavender-mist p-5 sm:p-6">
          <p className="text-sm text-mid-graphite">Código de cadastro de <b>{codigo.nome}</b>. Digite no app do tablet:</p>
          <p className="my-2 font-mono text-4xl font-bold tracking-[0.2em] text-electric-cobalt">{formatarCodigo(codigo.codigo)}</p>
          <p className="text-xs text-slate-gray">Vale por {VALIDADE_CODIGO_H} horas e só pode ser usado uma vez.</p>
          <Botao variante="discreto" className="mt-2" onClick={() => setCodigo(null)}>Fechar</Botao>
        </div>
      )}

      <div className="dock-card p-4 sm:p-5">
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar funcionário, unidade, microárea ou patrimônio" />
      </div>

      {erro && <Aviso>{erro}</Aviso>}

      <TabelaWrap>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={thCls}>Funcionário</th>
              <th className={thCls}>Unidade</th>
              <th className={thCls}>Expediente</th>
              <th className={thCls}>Cadastro no tablet</th>
              <th className={thCls}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {!tablets && <tr><td colSpan={5} className={`${tdCls} text-slate-gray`}>Carregando…</td></tr>}
            {tablets && visiveis.length === 0 && (
              <tr><td colSpan={5} className={`${tdCls} py-8 text-center text-slate-gray`}>{tablets.length ? 'Nada encontrado.' : 'Nenhum tablet cadastrado ainda.'}</td></tr>
            )}
            {visiveis.map((t) => (
              <tr key={t.id} className={`align-top hover:bg-faint-gray ${t.ativo ? '' : 'opacity-60'}`}>
                <td className={tdCls}>
                  <p className="font-semibold">{t.nome_acs}</p>
                  <p className="text-xs text-slate-gray">{[t.microarea && `Microárea ${t.microarea}`, t.patrimonio && `Pat. ${t.patrimonio}`].filter(Boolean).join(' | ')}</p>
                </td>
                <td className={tdCls}>
                  {t.unidade ?? '—'}
                  {t.unidade && !t.unidade_id && <p className="text-xs text-warning">Sem vínculo com o cadastro de unidades</p>}
                </td>
                <td className={tdCls}>
                  <p>{descreverExpediente(configDoTablet(t, padrao))}</p>
                  <p className="text-xs text-slate-gray">{temExpedienteProprio(t) ? 'Próprio' : 'Padrão'}</p>
                </td>
                <td className={tdCls}>
                  {!t.ativo ? <Selo texto="Inativo" /> : t.cadastrado_em ? (
                    <div className="space-y-1">
                      <div className="flex flex-wrap gap-1.5">
                        <Selo texto="Cadastrado" tom="sucesso" />
                        {t.protegido && <Selo texto="Modo protegido" tom="info" />}
                      </div>
                      <p className="text-xs text-slate-gray">{dataHoraBR(t.cadastrado_em)}{t.modelo ? ` | ${t.modelo}` : ''}{t.versao_app ? ` | app ${t.versao_app}` : ''}</p>
                    </div>
                  ) : t.codigo_cadastro ? (
                    <div>
                      <span className="font-mono font-bold tracking-widest text-electric-cobalt">{formatarCodigo(t.codigo_cadastro)}</span>
                      <p className="text-xs text-slate-gray">vale até {dataHoraBR(t.codigo_expira_em)}</p>
                    </div>
                  ) : <Selo texto="Sem código" tom="atencao" />}
                </td>
                <td className={`${tdCls} text-right`}>
                  <div className="flex justify-end gap-1">
                    <BotaoIcone icone={Pencil} rotulo="Editar" onClick={() => setForm({
                      id: t.id, nome: t.nome_acs, unidadeId: t.unidade_id ?? '', microarea: t.microarea ?? '', patrimonio: t.patrimonio ?? '', exp: expedienteDe(t, padrao),
                    })} />
                    {t.ativo && <BotaoIcone icone={KeyRound} rotulo="Novo código de cadastro" onClick={() => novoCodigo(t)} />}
                    <BotaoIcone icone={Power} rotulo={t.ativo ? 'Desativar' : 'Reativar'} perigo={t.ativo} onClick={() => alternarAtivo(t)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaWrap>

      <p className="flex items-center gap-1.5 text-xs text-slate-gray">
        <ShieldCheck className="size-3.5" aria-hidden />
        Modo protegido = o app está instalado como dono do aparelho e a localização fica travada ligada (veja o LEIAME).
      </p>

      <FormularioTablet form={form} unidades={unidades} padrao={padrao} onFechar={() => setForm(null)}
        onSalvo={(nome, novoCodigoGerado) => {
          setForm(null);
          if (novoCodigoGerado) setCodigo({ nome, codigo: novoCodigoGerado });
          mostrarRecado(novoCodigoGerado ? `Tablet de ${nome} cadastrado.` : 'Alterações salvas.');
          setVersao((v) => v + 1);
        }} />
    </div>
  );
}

function BotaoIcone({ icone: Icone, rotulo, onClick, perigo }: { icone: typeof Pencil; rotulo: string; onClick: () => void; perigo?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={rotulo} aria-label={rotulo}
      className={`flex size-9 items-center justify-center rounded-lg text-slate-gray transition-colors hover:bg-white ${perigo ? 'hover:text-danger' : 'hover:text-electric-cobalt'}`}>
      <Icone className="size-4" aria-hidden />
    </button>
  );
}

function FormularioTablet({ form, unidades, padrao, onFechar, onSalvo }: {
  form: Formulario | null; unidades: { valor: string; rotulo: string; detalhe?: string }[]; padrao: Config | null;
  onFechar: () => void; onSalvo: (nome: string, codigo: string | null) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [f, setF] = useState<Formulario | null>(form);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { setF(form); setErro(null); }, [form]);

  async function salvar() {
    if (!f) return;
    if (f.nome.trim().length < 2) return setErro('Informe o nome do funcionário.');
    if (f.exp.proprio && (!f.exp.dias.length || f.exp.fim <= f.exp.inicio)) {
      return setErro('Expediente inválido: marque pelo menos um dia e o fim precisa ser depois do início.');
    }
    setOcupado(true);
    setErro(null);
    const dados = {
      nome_acs: f.nome.trim(), unidade_id: f.unidadeId || null,
      // o nome da unidade é preenchido pelo banco a partir do cadastro
      ...(f.unidadeId ? {} : { unidade: null }),
      microarea: f.microarea.trim() || null,
      patrimonio: f.patrimonio.trim() || null, ...colunasExpediente(f.exp),
    };
    let codigo: string | null = null;
    const { error } = f.id
      ? await supabase.from('tablets').update(dados).eq('id', f.id)
      : await supabase.from('tablets').insert({
        ...dados, codigo_cadastro: (codigo = gerarCodigo()), codigo_expira_em: new Date(Date.now() + VALIDADE_CODIGO_H * 3600_000).toISOString(),
      });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    onSalvo(dados.nome_acs, codigo);
  }

  return (
    <Janela titulo={f?.id ? 'Editar tablet' : 'Novo tablet'} subtitulo={f?.id ? undefined : 'Depois de salvar aparece o código para digitar no app do tablet.'}
      aberta={!!f} onFechar={onFechar}
      rodape={<><Botao variante="discreto" onClick={onFechar}>Cancelar</Botao><Botao carregando={ocupado} onClick={salvar}>{f?.id ? 'Salvar' : 'Cadastrar e gerar código'}</Botao></>}>
      {f && (
        <div className="space-y-4">
          <Campo rotulo="Nome do funcionário"><input value={f.nome} maxLength={150} onChange={(e) => setF({ ...f, nome: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Unidade">
            <Escolha valor={f.unidadeId} onChange={(v) => setF({ ...f, unidadeId: v })} opcoes={unidades} vazio="Sem unidade" placeholder="Digite o nome da unidade" rotulo="Unidade" />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Microárea"><input value={f.microarea} maxLength={20} onChange={(e) => setF({ ...f, microarea: e.target.value })} className={inputCls} /></Campo>
            <Campo rotulo="Patrimônio do tablet"><input value={f.patrimonio} maxLength={40} onChange={(e) => setF({ ...f, patrimonio: e.target.value })} className={inputCls} /></Campo>
          </div>

          <fieldset className="space-y-3 rounded-2xl border border-linha p-4">
            <legend className="px-1 text-xs font-semibold text-slate-gray">Expediente deste funcionário</legend>
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-ink-charcoal">
              <input type="checkbox" className="size-4 accent-electric-cobalt" checked={!f.exp.proprio}
                onChange={(e) => setF({ ...f, exp: e.target.checked ? expedienteDe(null, padrao) : { ...f.exp, proprio: true } })} />
              Usar o expediente padrão <span className="text-slate-gray">({descreverExpediente(padrao)})</span>
            </label>
            {f.exp.proprio && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo rotulo="Início"><input type="time" value={f.exp.inicio} onChange={(e) => setF({ ...f, exp: { ...f.exp, inicio: e.target.value } })} className={inputCls} /></Campo>
                  <Campo rotulo="Fim"><input type="time" value={f.exp.fim} onChange={(e) => setF({ ...f, exp: { ...f.exp, fim: e.target.value } })} className={inputCls} /></Campo>
                </div>
                <DiasSemana dias={f.exp.dias} onChange={(dias) => setF({ ...f, exp: { ...f.exp, dias } })} />
              </>
            )}
          </fieldset>
          {erro && <Aviso>{erro}</Aviso>}
        </div>
      )}
    </Janela>
  );
}
