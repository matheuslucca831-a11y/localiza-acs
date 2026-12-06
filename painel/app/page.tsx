"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import Protegido from "@/components/Protegido";
import DetalheTablet from "@/components/DetalheTablet";
import { supabase } from "@/lib/supabase";
import { COLUNAS_TABLET, type Config, type Ponto, type Tablet } from "@/lib/tipos";
import { inicioDeHoje, normalizar, situacao, tempoRelativo } from "@/lib/util";

const Mapa = dynamic(() => import("@/components/Mapa"), {
  ssr: false,
  loading: () => <div className="mapa carregando">Carregando mapa…</div>,
});

export default function Pagina() {
  return (
    <Protegido>
      <PainelMapa />
    </Protegido>
  );
}

function PainelMapa() {
  const [tablets, setTablets] = useState<Tablet[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [busca, setBusca] = useState("");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [mostrarRastro, setMostrarRastro] = useState(false);
  const [rastro, setRastro] = useState<Ponto[]>([]);
  const [agora, setAgora] = useState(() => Date.now());

  // relógio para atualizar "há X min" e status online/offline
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);

  // carga inicial + tempo real
  useEffect(() => {
    supabase.from("tablets").select(COLUNAS_TABLET).eq("ativo", true).order("nome_acs")
      .then(({ data }) => setTablets((data as unknown as Tablet[]) ?? []));
    supabase.from("config").select("hora_inicio,hora_fim,dias,intervalo_seg,fuso").eq("id", 1).maybeSingle()
      .then(({ data }) => setConfig((data as Config) ?? null));

    const canal = supabase
      .channel("tablets-mapa")
      .on("postgres_changes", { event: "*", schema: "public", table: "tablets" }, (p) => {
        if (p.eventType === "DELETE") {
          setTablets((ts) => ts.filter((t) => t.id !== (p.old as { id: string }).id));
          return;
        }
        const novo = p.new as Tablet;
        setTablets((ts) => {
          const resto = ts.filter((t) => t.id !== novo.id);
          return novo.ativo ? [...resto, novo].sort((a, b) => a.nome_acs.localeCompare(b.nome_acs, "pt-BR")) : resto;
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, []);

  const selecionado = tablets.find((t) => t.id === selecionadoId) ?? null;

  // trajeto de hoje do tablet escolhido
  useEffect(() => {
    setRastro([]);
    if (!selecionadoId || !mostrarRastro) return;
    let vivo = true;
    supabase
      .from("localizacoes")
      .select("lat,lng,precisao,capturado_em")
      .eq("tablet_id", selecionadoId)
      .gte("capturado_em", inicioDeHoje(config?.fuso))
      .order("capturado_em")
      .limit(5000)
      .then(({ data }) => vivo && setRastro((data as Ponto[]) ?? []));
    return () => {
      vivo = false;
    };
  }, [selecionadoId, mostrarRastro, config?.fuso]);

  // novas posições do escolhido entram no fim do trajeto
  const ultimaPos = selecionado?.ultima_posicao_em;
  useEffect(() => {
    if (!mostrarRastro || !selecionado || selecionado.ultima_lat == null || selecionado.ultima_lng == null || !ultimaPos) return;
    setRastro((r) => {
      if (!r.length || r[r.length - 1].capturado_em >= ultimaPos) return r;
      return [...r, { lat: selecionado.ultima_lat!, lng: selecionado.ultima_lng!, precisao: selecionado.ultima_precisao, capturado_em: ultimaPos }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimaPos]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    if (!q) return tablets;
    return tablets.filter((t) =>
      [t.nome_acs, t.unidade, t.microarea, t.patrimonio].some((c) => normalizar(c).includes(q))
    );
  }, [tablets, busca]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tablets) {
      const k = situacao(t, config, agora).chave;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [tablets, config, agora]);

  function selecionar(id: string | null) {
    setSelecionadoId(id);
    setMostrarRastro(false);
  }

  return (
    <div className="painel">
      <aside className="lateral">
        {selecionado ? (
          <DetalheTablet
            tablet={selecionado}
            config={config}
            agora={agora}
            mostrarRastro={mostrarRastro}
            onRastro={setMostrarRastro}
            totalRastro={rastro.length}
            onVoltar={() => selecionar(null)}
          />
        ) : (
          <>
            <div className="resumo">
              <span><i style={{ background: "#1a9e5c" }} />{contagem.online ?? 0} online</span>
              <span><i style={{ background: "#e3a008" }} />{contagem.atraso ?? 0} sem sinal</span>
              <span><i style={{ background: "#d93025" }} />{contagem.offline ?? 0} offline</span>
              {!!contagem.fora && <span><i style={{ background: "#9aa0a6" }} />{contagem.fora} fora do expediente</span>}
            </div>

            <input
              className="campo-busca"
              placeholder="Buscar ACS, unidade, microárea…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtrados[0]) selecionar(filtrados[0].id);
              }}
              autoFocus
            />

            <ul className="lista-tablets">
              {filtrados.map((t) => {
                const s = situacao(t, config, agora);
                return (
                  <li key={t.id} onClick={() => selecionar(t.id)}>
                    <i className="ponto" style={{ background: s.cor }} />
                    <div>
                      <b>{t.nome_acs}</b>
                      <small>
                        {[t.unidade, t.microarea && `MA ${t.microarea}`].filter(Boolean).join(" · ")}
                      </small>
                      <small className="suave">
                        {s.rotulo}
                        {t.ultima_posicao_em ? ` · posição ${tempoRelativo(t.ultima_posicao_em, agora)}` : " · sem posição"}
                        {t.bateria != null ? ` · 🔋${t.bateria}%` : ""}
                      </small>
                    </div>
                  </li>
                );
              })}
              {filtrados.length === 0 && (
                <li className="vazio">{tablets.length ? "Nenhum tablet encontrado." : "Nenhum tablet cadastrado ainda."}</li>
              )}
            </ul>
          </>
        )}
      </aside>

      <section className="area-mapa">
        <Mapa
          tablets={tablets}
          config={config}
          agora={agora}
          selecionado={selecionado}
          rastro={mostrarRastro ? rastro : []}
          onSelecionar={(id) => selecionar(id)}
        />
      </section>
    </div>
  );
}
