"use client";

import { useEffect, useMemo, useState } from "react";
import Protegido from "@/components/Protegido";
import BuscaDigitavel from "@/components/BuscaDigitavel";
import { supabase } from "@/lib/supabase";
import { COLUNAS_TABLET, type Config, type Tablet } from "@/lib/tipos";
import { dataHora, DIAS, gerarCodigo, normalizar } from "@/lib/util";

const VALIDADE_CODIGO_H = 48;

export default function Pagina() {
  return (
    <Protegido>
      <GestaoTablets />
    </Protegido>
  );
}

function GestaoTablets() {
  const [tablets, setTablets] = useState<Tablet[]>([]);
  const [busca, setBusca] = useState("");
  const [codigoNovo, setCodigoNovo] = useState<{ nome: string; codigo: string } | null>(null);

  async function carregar() {
    const { data } = await supabase.from("tablets").select(COLUNAS_TABLET).order("nome_acs");
    setTablets((data as unknown as Tablet[]) ?? []);
  }

  useEffect(() => {
    carregar();
  }, []);

  const unidades = useMemo(() => [...new Set(tablets.map((t) => t.unidade).filter(Boolean) as string[])].sort(), [tablets]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return q ? tablets.filter((t) => [t.nome_acs, t.unidade, t.microarea, t.patrimonio].some((c) => normalizar(c).includes(q))) : tablets;
  }, [tablets, busca]);

  async function novoCodigo(t: Tablet) {
    if (t.cadastrado_em && !confirm(`Gerar um novo código para ${t.nome_acs}? O tablet atual será desconectado e precisará ser cadastrado de novo.`)) return;
    const codigo = gerarCodigo();
    const { error } = await supabase
      .from("tablets")
      .update({
        codigo_cadastro: codigo,
        codigo_expira_em: new Date(Date.now() + VALIDADE_CODIGO_H * 3600_000).toISOString(),
        token_hash: null,
        cadastrado_em: null,
      })
      .eq("id", t.id);
    if (error) return alert("Erro: " + error.message);
    setCodigoNovo({ nome: t.nome_acs, codigo });
    carregar();
  }

  async function alternarAtivo(t: Tablet) {
    if (t.ativo && !confirm(`Desativar o tablet de ${t.nome_acs}? Ele para de enviar localização.`)) return;
    const { error } = await supabase.from("tablets").update({ ativo: !t.ativo }).eq("id", t.id);
    if (error) return alert("Erro: " + error.message);
    carregar();
  }

  return (
    <div className="pagina">
      <div className="colunas">
        <NovoTablet
          unidades={unidades}
          onCriado={(nome, codigo) => {
            setCodigoNovo({ nome, codigo });
            carregar();
          }}
        />
        <Expediente />
      </div>

      {codigoNovo && (
        <div className="cartao destaque">
          <p>Código de cadastro para <b>{codigoNovo.nome}</b> — digite no app do tablet:</p>
          <p className="codigo">{codigoNovo.codigo}</p>
          <p className="suave">Vale por {VALIDADE_CODIGO_H} horas e só pode ser usado uma vez.</p>
          <button className="link" onClick={() => setCodigoNovo(null)}>Fechar</button>
        </div>
      )}

      <div className="cartao">
        <div className="cabecalho-lista">
          <h2>Tablets ({tablets.length})</h2>
          <input className="campo-busca" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <table className="tabela">
          <thead>
            <tr>
              <th>ACS</th>
              <th>Unidade</th>
              <th>Microárea</th>
              <th>Patrimônio</th>
              <th>Cadastro no tablet</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtrados.map((t) => (
              <tr key={t.id} className={t.ativo ? "" : "inativo"}>
                <td>{t.nome_acs}</td>
                <td>{t.unidade ?? "—"}</td>
                <td>{t.microarea ?? "—"}</td>
                <td>{t.patrimonio ?? "—"}</td>
                <td>
                  {!t.ativo ? (
                    "Desativado"
                  ) : t.cadastrado_em ? (
                    <>
                      Cadastrado em {dataHora(t.cadastrado_em)}
                      {t.modelo && <small className="suave"> · {t.modelo}</small>}
                    </>
                  ) : t.codigo_cadastro ? (
                    <>
                      Código <b className="mono">{t.codigo_cadastro}</b>
                      <small className="suave"> · vale até {dataHora(t.codigo_expira_em)}</small>
                    </>
                  ) : (
                    "Sem código"
                  )}
                </td>
                <td className="acoes-linha">
                  {t.ativo && <button className="link" onClick={() => novoCodigo(t)}>Novo código</button>}
                  <button className="link" onClick={() => alternarAtivo(t)}>{t.ativo ? "Desativar" : "Reativar"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NovoTablet({ unidades, onCriado }: { unidades: string[]; onCriado: (nome: string, codigo: string) => void }) {
  const [nome, setNome] = useState("");
  const [unidade, setUnidade] = useState("");
  const [microarea, setMicroarea] = useState("");
  const [patrimonio, setPatrimonio] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      className="cartao"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(null);
        const codigo = gerarCodigo();
        const { error } = await supabase.from("tablets").insert({
          nome_acs: nome.trim(),
          unidade: unidade.trim() || null,
          microarea: microarea.trim() || null,
          patrimonio: patrimonio.trim() || null,
          codigo_cadastro: codigo,
          codigo_expira_em: new Date(Date.now() + VALIDADE_CODIGO_H * 3600_000).toISOString(),
        });
        setSalvando(false);
        if (error) return setErro(error.message);
        onCriado(nome.trim(), codigo);
        setNome("");
        setMicroarea("");
        setPatrimonio("");
      }}
    >
      <h2>Novo tablet</h2>
      <label>Nome do ACS<input value={nome} onChange={(e) => setNome(e.target.value)} required /></label>
      <label>
        Unidade
        <BuscaDigitavel valor={unidade} onChange={setUnidade} opcoes={unidades} placeholder="Digite a unidade" permitirNovo />
      </label>
      <div className="linha">
        <label>Microárea<input value={microarea} onChange={(e) => setMicroarea(e.target.value)} /></label>
        <label>Patrimônio<input value={patrimonio} onChange={(e) => setPatrimonio(e.target.value)} /></label>
      </div>
      {erro && <p className="erro">{erro}</p>}
      <button className="primario" disabled={salvando}>{salvando ? "Salvando…" : "Cadastrar e gerar código"}</button>
    </form>
  );
}

function Expediente() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("config").select("hora_inicio,hora_fim,dias,intervalo_seg,fuso").eq("id", 1).maybeSingle()
      .then(({ data }) => data && setCfg({ ...(data as Config), hora_inicio: data.hora_inicio.slice(0, 5), hora_fim: data.hora_fim.slice(0, 5) }));
  }, []);

  if (!cfg) return <div className="cartao">Carregando expediente…</div>;

  return (
    <form
      className="cartao"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        if (cfg.hora_fim <= cfg.hora_inicio) return setMsg("O fim precisa ser depois do início.");
        const { error } = await supabase
          .from("config")
          .update({ hora_inicio: cfg.hora_inicio, hora_fim: cfg.hora_fim, dias: cfg.dias, intervalo_seg: cfg.intervalo_seg, atualizado_em: new Date().toISOString() })
          .eq("id", 1);
        setMsg(error ? "Erro: " + error.message : "Salvo. Os tablets recebem na próxima sincronização.");
      }}
    >
      <h2>Expediente</h2>
      <p className="suave pequeno">A localização só é coletada nesses dias e horários. Fora deles, o app desliga o GPS e o servidor descarta qualquer ponto.</p>
      <div className="linha">
        <label>Início<input type="time" value={cfg.hora_inicio} onChange={(e) => setCfg({ ...cfg, hora_inicio: e.target.value })} required /></label>
        <label>Fim<input type="time" value={cfg.hora_fim} onChange={(e) => setCfg({ ...cfg, hora_fim: e.target.value })} required /></label>
        <label>
          Intervalo (s)
          <input
            type="number" min={10} max={600} value={cfg.intervalo_seg}
            onChange={(e) => setCfg({ ...cfg, intervalo_seg: Number(e.target.value) })} required
          />
        </label>
      </div>
      <div className="dias">
        {DIAS.map((d, i) => {
          const n = i + 1;
          return (
            <label key={d} className="check">
              <input
                type="checkbox"
                checked={cfg.dias.includes(n)}
                onChange={(e) =>
                  setCfg({ ...cfg, dias: e.target.checked ? [...cfg.dias, n].sort() : cfg.dias.filter((x) => x !== n) })
                }
              />
              {d}
            </label>
          );
        })}
      </div>
      {msg && <p className="suave">{msg}</p>}
      <button className="primario">Salvar expediente</button>
    </form>
  );
}
