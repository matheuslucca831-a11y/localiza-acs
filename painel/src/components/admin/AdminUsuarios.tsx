'use client';

import { useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Power, Smartphone, UserCog, Wand2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataHoraBR, mensagemErro, normalizar } from '@/lib/formato';
import { problemaSenha } from '@/lib/acesso';
import { criarUsuario, definirAtivo, gerarSenhaTemporaria, liberarNovoCelular, redefinirSenha, type NovoUsuario } from '@/lib/adminUsuarios';
import { PAPEIS, type Papel } from '@/lib/types';
import Escolha from '@/components/Escolha';
import Janela from '@/components/Janela';
import { iniciais } from '@/components/Shell';
import { mostrarRecado } from '@/components/Recado';
import { Aviso, Botao, Campo, CampoBusca, Selo, TabelaWrap, inputCls, tdCls, thCls } from '@/components/ui';

type Usuario = {
  id: string; nome: string; email: string; papel: Papel; ativo: boolean; deve_trocar_senha: boolean; ultimo_acesso_em: string | null;
};

const OPCOES_PAPEL = (Object.keys(PAPEIS) as Papel[]).map((p) => ({ valor: p, rotulo: PAPEIS[p].rotulo, detalhe: PAPEIS[p].descricao }));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AdminUsuarios({ meuId }: { meuId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState<NovoUsuario | null>(null);
  const [senhaMostrada, setSenhaMostrada] = useState<{ nome: string; senha: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase.from('perfis').select('id, nome, email, papel, ativo, deve_trocar_senha, ultimo_acesso_em').order('nome')
      .then(({ data, error }) => {
        if (!vivo) return;
        setLista((data as Usuario[]) ?? []);
        setErro(error ? mensagemErro(error) : null);
      });
    return () => { vivo = false; };
  }, [supabase, versao]);

  const visiveis = useMemo(() => {
    const t = normalizar(busca);
    return (lista ?? []).filter((u) => !t || normalizar(`${u.nome} ${u.email} ${PAPEIS[u.papel].rotulo}`).includes(t));
  }, [lista, busca]);

  async function executar(id: string, acao: () => Promise<{ erro?: string }>, recado: string) {
    setOcupado(id);
    setErro(null);
    const r = await acao();
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    mostrarRecado(recado);
    setVersao((v) => v + 1);
  }

  async function mudarPapel(u: Usuario) {
    const novoPapel: Papel = u.papel === 'administrador' ? 'coordenador' : 'administrador';
    if (!window.confirm(`Mudar ${u.nome} para ${PAPEIS[novoPapel].rotulo}?`)) return;
    setOcupado(u.id);
    const { error } = await supabase.from('perfis').update({ papel: novoPapel }).eq('id', u.id);
    setOcupado(null);
    if (error) return setErro(mensagemErro(error));
    mostrarRecado(`${u.nome} agora é ${PAPEIS[novoPapel].rotulo}.`);
    setVersao((v) => v + 1);
  }

  async function novaSenha(u: Usuario) {
    if (!window.confirm(`Gerar uma senha temporária para ${u.nome}? As sessões abertas dessa pessoa serão encerradas.`)) return;
    const senha = gerarSenhaTemporaria();
    setOcupado(u.id);
    const r = await redefinirSenha(u.id, senha);
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    setSenhaMostrada({ nome: u.nome, senha });
    setVersao((v) => v + 1);
  }

  return (
    <div className="space-y-5">
      <div className="dock-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar por nome ou e-mail" className="sm:w-80" />
        <Botao onClick={() => setNovo({ nome: '', email: '', senha: gerarSenhaTemporaria(), papel: 'coordenador' })}>
          <Plus className="size-4" aria-hidden /> Novo acesso
        </Botao>
      </div>

      {erro && <Aviso>{erro}</Aviso>}
      {senhaMostrada && (
        <Aviso tom="info">
          Senha temporária de <b>{senhaMostrada.nome}</b>: <span className="font-mono text-base">{senhaMostrada.senha}</span>.
          Passe pessoalmente; no próximo acesso a pessoa cria a própria senha.{' '}
          <button type="button" className="underline" onClick={() => setSenhaMostrada(null)}>Fechar</button>
        </Aviso>
      )}

      <TabelaWrap>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={thCls}>Pessoa</th>
              <th className={thCls}>Acesso</th>
              <th className={thCls}>Situação</th>
              <th className={`${thCls} hidden md:table-cell`}>Último acesso</th>
              <th className={thCls}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {!lista && <tr><td colSpan={5} className={`${tdCls} text-slate-gray`}>Carregando…</td></tr>}
            {lista && visiveis.length === 0 && <tr><td colSpan={5} className={`${tdCls} py-8 text-center text-slate-gray`}>Ninguém encontrado.</td></tr>}
            {visiveis.map((u) => {
              const eu = u.id === meuId;
              return (
                <tr key={u.id} className={`align-middle hover:bg-faint-gray ${u.ativo ? '' : 'opacity-60'}`}>
                  <td className={tdCls}>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-lavender-mist text-xs font-black text-electric-cobalt">
                        {iniciais(u.nome)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{u.nome}{eu && <span className="ml-1.5 text-xs font-normal text-slate-gray">(você)</span>}</p>
                        <p className="truncate text-xs text-slate-gray">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className={tdCls}><Selo texto={PAPEIS[u.papel].rotulo} /></td>
                  <td className={tdCls}>
                    <Selo texto={!u.ativo ? 'Inativo' : u.deve_trocar_senha ? 'Troca de senha pendente' : 'Ativo'} />
                  </td>
                  <td className={`${tdCls} hidden whitespace-nowrap text-xs text-slate-gray md:table-cell`}>{dataHoraBR(u.ultimo_acesso_em)}</td>
                  <td className={`${tdCls} text-right`}>
                    {!eu && (
                      <div className="flex flex-wrap justify-end gap-1">
                        <Acao icone={UserCog} rotulo={u.papel === 'administrador' ? 'Tornar coordenador' : 'Tornar administrador'}
                          desabilitado={!!ocupado} onClick={() => mudarPapel(u)} />
                        <Acao icone={KeyRound} rotulo="Senha temporária" desabilitado={!!ocupado} onClick={() => novaSenha(u)} />
                        <Acao icone={Smartphone} rotulo="Liberar novo celular" desabilitado={!!ocupado}
                          onClick={() => window.confirm(`Apagar o app autenticador de ${u.nome}? No próximo acesso a pessoa cadastra o celular novo.`)
                            && executar(u.id, () => liberarNovoCelular(u.id), `Novo celular liberado para ${u.nome}.`)} />
                        <Acao icone={Power} rotulo={u.ativo ? 'Desativar' : 'Reativar'} perigo={u.ativo} desabilitado={!!ocupado}
                          onClick={() => (!u.ativo || window.confirm(`Desativar ${u.nome}? O login é bloqueado e as sessões abertas são encerradas.`))
                            && executar(u.id, () => definirAtivo(u.id, !u.ativo), u.ativo ? `${u.nome} foi desativado.` : `${u.nome} foi reativado.`)} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaWrap>

      <NovoAcesso dados={novo} onFechar={() => setNovo(null)}
        onCriado={(nome, senha) => {
          setNovo(null);
          setSenhaMostrada({ nome, senha });
          mostrarRecado(`Acesso de ${nome} criado.`);
          setVersao((v) => v + 1);
        }} />
    </div>
  );
}

function Acao({ icone: Icone, rotulo, onClick, desabilitado, perigo }: {
  icone: typeof KeyRound; rotulo: string; onClick: () => void; desabilitado?: boolean; perigo?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={desabilitado} title={rotulo} aria-label={rotulo}
      className={`flex size-9 items-center justify-center rounded-lg text-slate-gray transition-colors hover:bg-white disabled:opacity-40 ${
        perigo ? 'hover:text-danger' : 'hover:text-electric-cobalt'}`}>
      <Icone className="size-4" aria-hidden />
    </button>
  );
}

function NovoAcesso({ dados, onFechar, onCriado }: { dados: NovoUsuario | null; onFechar: () => void; onCriado: (nome: string, senha: string) => void }) {
  const [f, setF] = useState<NovoUsuario | null>(dados);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { setF(dados); setErro(null); }, [dados]);

  async function salvar() {
    if (!f) return;
    if (f.nome.trim().length < 2) return setErro('Informe o nome.');
    if (!EMAIL.test(f.email.trim())) return setErro('Informe um e-mail válido.');
    const p = problemaSenha(f.senha, f.email);
    if (p) return setErro(p);
    setOcupado(true);
    setErro(null);
    const r = await criarUsuario(f);
    setOcupado(false);
    if (r.erro) return setErro(r.erro);
    onCriado(f.nome.trim(), f.senha);
  }

  return (
    <Janela titulo="Novo acesso ao painel" subtitulo="A pessoa entra com o e-mail e a senha temporária, cria a própria senha e cadastra o app autenticador."
      aberta={!!f} onFechar={onFechar}
      rodape={<><Botao variante="discreto" onClick={onFechar}>Cancelar</Botao><Botao carregando={ocupado} onClick={salvar}>Criar acesso</Botao></>}>
      {f && (
        <div className="space-y-4">
          <Campo rotulo="Nome completo"><input value={f.nome} maxLength={150} onChange={(e) => setF({ ...f, nome: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="E-mail (é o login)">
            <input type="email" value={f.email} maxLength={120} autoCapitalize="none" onChange={(e) => setF({ ...f, email: e.target.value })} className={inputCls} />
          </Campo>
          <Campo rotulo="Tipo de acesso">
            <Escolha valor={f.papel} onChange={(v) => setF({ ...f, papel: (v || 'coordenador') as Papel })} opcoes={OPCOES_PAPEL} rotulo="Tipo de acesso" />
          </Campo>
          <Campo rotulo="Senha temporária" dica="Anote e passe pessoalmente. Ela vale só para o primeiro acesso.">
            <div className="flex gap-2">
              <input value={f.senha} maxLength={72} onChange={(e) => setF({ ...f, senha: e.target.value })} className={`${inputCls} font-mono`} />
              <Botao variante="secundario" onClick={() => setF({ ...f, senha: gerarSenhaTemporaria() })} title="Gerar outra">
                <Wand2 className="size-4" aria-hidden /> Gerar
              </Botao>
            </div>
          </Campo>
          {erro && <Aviso>{erro}</Aviso>}
        </div>
      )}
    </Janela>
  );
}
