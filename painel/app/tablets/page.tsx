"use client";

import { useEffect, useMemo, useState } from "react";
import Protegido from "@/components/Protegido";
import BuscaDigitavel from "@/components/BuscaDigitavel";
import { supabase } from "@/lib/supabase";
import { COLUNAS_TABLET, type Config, type Tablet } from "@/lib/tipos";
import { configDoTablet, dataHora, descreverExpediente, DIAS, gerarCodigo, normalizar, temExpedienteProprio } from "@/lib/util";

const VALIDADE_CODIGO_H = 48;

export default function Pagina() {
  return (
    <Protegido>
      <GestaoTablets />
    </Protegido>
  );
}

// ---------------------------------------------------------------------
// Expediente de um funcionário (próprio ou padrão)
// ---------------------------------------------------------------------
type ExpedienteForm = { proprio: boolean; inicio: string; fim: string; dias: number[] };

function expedienteDe(t: Tablet | null, padrao: Config | null): ExpedienteForm {
  if (t && temExpedienteProprio(t)) {
    return { proprio: true, inicio: t.exp_inicio!.slice(0, 5), fim: t.exp_fim!.slice(0, 5), dias: [...t.exp_dias!] };
  }
  return {
    proprio: false,
    inicio: padrao?.hora_inicio.slice(0, 5) ?? "07:00",
    fim: padrao?.hora_fim.slice(0, 5) ?? "17:00",
    dias: padrao ? [...padrao.dias] : [1, 2, 3, 4, 5],
  };
}

function validarExpediente(v: ExpedienteForm): string | null {
  if (!v.proprio) return null;
  if (!v.dias.length) return "Marque pelo menos um dia.";
  if (!v.inicio || !v.fim || v.fim <= v.inicio) return "O fim do expediente precisa ser depois do início.";
  return null;
}

function colunasExpediente(v: ExpedienteForm) {
  return v.proprio
    ? { exp_inicio: v.inicio, exp_fim: v.fim, exp_dias: [...v.dias].sort((a, b) => a - b) }
    : { exp_inicio: null, exp_fim: null, exp_dias: null };
}

function CamposDias({ dias, onChange }: { dias: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="dias">
      {DIAS.map((d, i) => {
        const n = i + 1;
        return (
          <label key={d} className="check">
            <input
              type="checkbox"
              checked={dias.includes(n)}
              onChange={(e) => onChange(e.target.checked ? [...dias, n].sort((a, b) => a - b) : dias.filter((x) => x !== n))}
            />
            {d}
          </label>
        );
      })}
    </div>
  );
}

function EditorExpediente({ valor, onChange, padrao }: { valor: ExpedienteForm; onChange: (v: ExpedienteForm) => void; padrao: Config | null }) {
  return (
    <div className="expediente-editor">
      <label className="check">
        <input
          type="checkbox"
          checked={!valor.proprio}
          onChange={(e) => onChange(e.target.checked ? expedienteDe(null, padrao) : { ...valor, proprio: true })}
        />
        Usar o expediente padrão <span className="suave">({descreverExpediente(padrao)})</span>
      </label>
      {valor.proprio && (
        <>
          <div className="linha">
            <label>Início<input type="time" value={valor.inicio} onChange={(e) => onChange({ ...valor, inicio: e.target.value })} required /></label>
            <label>Fim<input type="time" value={valor.fim} onChange={(e) => onChange({ ...valor, fim: e.target.value })} required /></label>
          </div>
          <CamposDias dias={valor.dias} onChange={(dias) => onChange({ ...valor, dias })} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------

function GestaoTablets() {
  const [tablets, setTablets] = useState<Tablet[]>([]);
  const [padrao, setPadrao] = useState<Config | null>(null);
  const [busca, setBusca] = useState("");
  const [codigoNovo, setCodigoNovo] = useState<{ nome: string; codigo: string } | null>(null);
  const [editando, setEditando] = useState<Tablet | null>(null);

  async function carregar() {
    const { data } = await supabase.from("tablets").select(COLUNAS_TABLET).order("nome_acs");
    setTablets((data as unknown as Tablet[]) ?? []);
  }

  async function carregarPadrao() {
    const { data } = await supabase.from("config").select("hora_inicio,hora_fim,dias,intervalo_seg,fuso").eq("id", 1).maybeSingle();
    if (data) setPadrao(data as Config);
  }

  useEffect(() => {
    carregar();
    carregarPadrao();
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
          padrao={padrao}
          onCriado={(nome, codigo) => {
            setCodigoNovo({ nome, codigo });
            carregar();
          }}
        />
        <ExpedientePadrao cfg={padrao} onSalvo={(c) => setPadrao(c)} />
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
              <th>Funcionário</th>
              <th>Unidade</th>
              <th>Microárea</th>
              <th>Expediente</th>
              <th>Cadastro no tablet</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtrados.map((t) => (
              <tr key={t.id} className={t.ativo ? "" : "inativo"}>
                <td>
                  {t.nome_acs}
                  {t.patrimonio && <small className="suave"><br />Pat. {t.patrimonio}</small>}
                </td>
                <td>{t.unidade ?? "—"}</td>
                <td>{t.microarea ?? "—"}</td>
                <td>
                  {descreverExpediente(configDoTablet(t, padrao))}
                  {temExpedienteProprio(t) ? <span className="tag">próprio</span> : <small className="suave"> (padrão)</small>}
                </td>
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
                  <button className="link" onClick={() => setEditando(t)}>Expediente</button>
                  {t.ativo && <button className="link" onClick={() => novoCodigo(t)}>Novo código</button>}
                  <button className="link" onClick={() => alternarAtivo(t)}>{t.ativo ? "Desativar" : "Reativar"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <EditarExpediente
          tablet={editando}
          padrao={padrao}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function EditarExpediente({ tablet, padrao, onFechar, onSalvo }: { tablet: Tablet; padrao: Config | null; onFechar: () => void; onSalvo: () => void }) {
  const [exp, setExp] = useState<ExpedienteForm>(() => expedienteDe(tablet, padrao));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  return (
    <div className="modal" onClick={onFechar}>
      <form
        className="cartao"
        style={{ width: "min(520px, 95vw)" }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          const problema = validarExpediente(exp);
          if (problema) return setErro(problema);
          setSalvando(true);
          const { error } = await supabase.from("tablets").update(colunasExpediente(exp)).eq("id", tablet.id);
          setSalvando(false);
          if (error) return setErro(error.message);
          onSalvo();
        }}
      >
        <h2>Expediente de {tablet.nome_acs}</h2>
        <p className="suave pequeno">A localização deste funcionário só é coletada nesses dias e horários. O tablet recebe a mudança em até 1 minuto.</p>
        <EditorExpediente valor={exp} onChange={setExp} padrao={padrao} />
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes">
          <button className="primario" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
          <button type="button" onClick={onFechar}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}

function NovoTablet({ unidades, padrao, onCriado }: { unidades: string[]; padrao: Config | null; onCriado: (nome: string, codigo: string) => void }) {
  const [nome, setNome] = useState("");
  const [unidade, setUnidade] = useState("");
  const [microarea, setMicroarea] = useState("");
  const [patrimonio, setPatrimonio] = useState("");
  const [exp, setExp] = useState<ExpedienteForm>(() => expedienteDe(null, padrao));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      className="cartao"
      onSubmit={async (e) => {
        e.preventDefault();
        const problema = validarExpediente(exp);
        if (problema) return setErro(problema);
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
          ...colunasExpediente(exp),
        });
        setSalvando(false);
        if (error) return setErro(error.message);
        onCriado(nome.trim(), codigo);
        setNome("");
        setMicroarea("");
        setPatrimonio("");
        setExp(expedienteDe(null, padrao));
      }}
    >
      <h2>Novo tablet</h2>
      <label>Nome do funcionário<input value={nome} onChange={(e) => setNome(e.target.value)} required /></label>
      <label>
        Unidade
        <BuscaDigitavel valor={unidade} onChange={setUnidade} opcoes={unidades} placeholder="Digite a unidade" permitirNovo />
      </label>
      <div className="linha">
        <label>Microárea<input value={microarea} onChange={(e) => setMicroarea(e.target.value)} /></label>
        <label>Patrimônio<input value={patrimonio} onChange={(e) => setPatrimonio(e.target.value)} /></label>
      </div>
      <label>Expediente</label>
      <EditorExpediente valor={exp} onChange={setExp} padrao={padrao} />
      {erro && <p className="erro">{erro}</p>}
      <button className="primario" disabled={salvando}>{salvando ? "Salvando…" : "Cadastrar e gerar código"}</button>
    </form>
  );
}

function ExpedientePadrao({ cfg: inicial, onSalvo }: { cfg: Config | null; onSalvo: (c: Config) => void }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (inicial && !cfg) setCfg({ ...inicial, hora_inicio: inicial.hora_inicio.slice(0, 5), hora_fim: inicial.hora_fim.slice(0, 5) });
  }, [inicial, cfg]);

  if (!cfg) return <div className="cartao">Carregando expediente…</div>;

  return (
    <form
      className="cartao"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        if (!cfg.dias.length) return setMsg("Marque pelo menos um dia.");
        if (cfg.hora_fim <= cfg.hora_inicio) return setMsg("O fim precisa ser depois do início.");
        const { error } = await supabase
          .from("config")
          .update({ hora_inicio: cfg.hora_inicio, hora_fim: cfg.hora_fim, dias: cfg.dias, intervalo_seg: cfg.intervalo_seg, atualizado_em: new Date().toISOString() })
          .eq("id", 1);
        if (error) return setMsg("Erro: " + error.message);
        setMsg("Salvo. Os tablets recebem a mudança em até 1 minuto.");
        onSalvo(cfg);
      }}
    >
      <h2>Expediente padrão</h2>
      <p className="suave pequeno">
        Vale para quem não tem expediente próprio. A localização só é coletada nesses dias e horários; fora deles o app desliga o GPS e
        o servidor descarta qualquer ponto. O intervalo de envio vale para todos.
      </p>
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
      <CamposDias dias={cfg.dias} onChange={(dias) => setCfg({ ...cfg, dias })} />
      {msg && <p className="suave">{msg}</p>}
      <button className="primario">Salvar expediente padrão</button>
    </form>
  );
}
