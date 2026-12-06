"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Comando, Config, Foto, Tablet, TipoComando } from "@/lib/tipos";
import {
  configDoTablet, dataHora, dentroDoHorario, descreverExpediente, hora, ROTULO_STATUS, ROTULO_TIPO, situacao,
  temExpedienteProprio, tempoRelativo,
} from "@/lib/util";

type Props = {
  tablet: Tablet;
  config: Config | null;
  agora: number;
  mostrarRastro: boolean;
  onRastro: (v: boolean) => void;
  totalRastro: number;
  onVoltar: () => void;
};

type FotoComUrl = Foto & { url?: string };

export default function DetalheTablet({ tablet, config, agora, mostrarRastro, onRastro, totalRastro, onVoltar }: Props) {
  const [comandos, setComandos] = useState<Comando[]>([]);
  const [fotos, setFotos] = useState<FotoComUrl[]>([]);
  const [enviando, setEnviando] = useState<TipoComando | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ampliada, setAmpliada] = useState<FotoComUrl | null>(null);

  // histórico de comandos + fotos, com atualização em tempo real
  useEffect(() => {
    let vivo = true;

    async function carregarComandos() {
      const { data } = await supabase
        .from("comandos")
        .select("*")
        .eq("tablet_id", tablet.id)
        .order("criado_em", { ascending: false })
        .limit(15);
      if (vivo) setComandos((data as Comando[]) ?? []);
    }

    async function carregarFotos() {
      const { data } = await supabase
        .from("fotos")
        .select("*")
        .eq("tablet_id", tablet.id)
        .order("criado_em", { ascending: false })
        .limit(12);
      const lista = (data as Foto[]) ?? [];
      if (!lista.length) {
        if (vivo) setFotos([]);
        return;
      }
      const { data: urls } = await supabase.storage.from("fotos").createSignedUrls(lista.map((f) => f.caminho), 3600);
      const porCaminho = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
      if (vivo) setFotos(lista.map((f) => ({ ...f, url: porCaminho.get(f.caminho) ?? undefined })));
    }

    carregarComandos();
    carregarFotos();

    const canal = supabase
      .channel(`detalhe-${tablet.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "comandos", filter: `tablet_id=eq.${tablet.id}` }, carregarComandos)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "fotos", filter: `tablet_id=eq.${tablet.id}` }, carregarFotos)
      .subscribe();

    return () => {
      vivo = false;
      supabase.removeChannel(canal);
    };
  }, [tablet.id]);

  async function enviar(tipo: TipoComando) {
    setEnviando(tipo);
    setErro(null);
    const { error } = await supabase.from("comandos").insert({ tablet_id: tablet.id, tipo });
    if (error) setErro("Não foi possível enviar o comando: " + error.message);
    setEnviando(null);
  }

  async function cancelar(c: Comando) {
    setErro(null);
    const { error } = await supabase
      .from("comandos")
      .update({ status: "cancelado", detalhe: "Cancelado pelo painel", concluido_em: new Date().toISOString() })
      .eq("id", c.id)
      .in("status", ["pendente", "entregue"]);
    if (error) setErro("Não foi possível cancelar: " + error.message);
  }

  const s = situacao(tablet, config, agora);
  const expediente = configDoTablet(tablet, config);
  const noExpediente = dentroDoHorario(expediente, new Date(agora));
  const pedidoAberto = comandos.find((c) => c.tipo === "foto" && (c.status === "pendente" || c.status === "entregue"));
  const fotoEmAndamento = !!pedidoAberto;
  const alarmeAtivo = comandos.find((c) => c.tipo === "alarme")?.status;
  const alarmeTocando = alarmeAtivo === "pendente" || alarmeAtivo === "entregue";
  const temPosicao = tablet.ultima_lat != null && tablet.ultima_lng != null;

  return (
    <div className="detalhe">
      <button className="link" onClick={onVoltar}>← Todos os tablets</button>

      <h2>{tablet.nome_acs}</h2>
      <p className="suave">
        {[tablet.unidade, tablet.microarea && `Microárea ${tablet.microarea}`, tablet.patrimonio && `Pat. ${tablet.patrimonio}`]
          .filter(Boolean).join(" · ") || "Sem unidade"}
      </p>

      <div className="selo" style={{ background: s.cor }}>{s.rotulo}</div>

      <dl className="dados">
        <dt>Expediente</dt>
        <dd>
          {descreverExpediente(expediente)}
          {temExpedienteProprio(tablet) ? <span className="tag">próprio</span> : <span className="suave"> (padrão)</span>}
        </dd>
        <dt>Última posição</dt>
        <dd>
          {temPosicao ? (
            <>
              {tablet.ultima_lat!.toFixed(6)}, {tablet.ultima_lng!.toFixed(6)}
              {tablet.ultima_precisao != null && <> (±{Math.round(tablet.ultima_precisao)} m)</>}
              <br />
              <span className="suave">{hora(tablet.ultima_posicao_em)} · {tempoRelativo(tablet.ultima_posicao_em, agora)}</span>
            </>
          ) : "Nenhuma ainda"}
        </dd>
        <dt>Último contato</dt>
        <dd>{tempoRelativo(tablet.ultimo_contato, agora)}</dd>
        <dt>Bateria</dt>
        <dd>
          {tablet.bateria != null ? `${tablet.bateria}%` : "—"}
          {tablet.carregando ? " (carregando)" : ""}
        </dd>
        <dt>GPS do aparelho</dt>
        <dd>{tablet.gps_ativo == null ? "—" : tablet.gps_ativo ? "Ligado" : <span className="erro">Desligado</span>}</dd>
        {!!tablet.pontos_na_fila && tablet.pontos_na_fila > 0 && (
          <>
            <dt>Na fila do tablet</dt>
            <dd>{tablet.pontos_na_fila} pontos sem enviar</dd>
          </>
        )}
        <dt>Aparelho</dt>
        <dd>{tablet.modelo ?? "—"} {tablet.versao_app && <span className="suave">· app {tablet.versao_app}</span>}</dd>
      </dl>

      {temPosicao && (
        <p>
          <a href={`https://www.google.com/maps?q=${tablet.ultima_lat},${tablet.ultima_lng}`} target="_blank" rel="noreferrer">
            Abrir no Google Maps ↗
          </a>
        </p>
      )}

      <label className="check">
        <input type="checkbox" checked={mostrarRastro} onChange={(e) => onRastro(e.target.checked)} />
        Mostrar o trajeto de hoje {mostrarRastro && <span className="suave">({totalRastro} pontos)</span>}
      </label>

      <h3>Ações</h3>
      <div className="acoes">
        <button
          className="primario"
          disabled={!!enviando || fotoEmAndamento || !noExpediente || !tablet.cadastrado_em || !tablet.ativo}
          title={!noExpediente ? "Pedidos de foto só no expediente" : fotoEmAndamento ? "Já existe um pedido de foto em andamento" : ""}
          onClick={() => enviar("foto")}
        >
          📷 Pedir foto
        </button>
        {!alarmeTocando ? (
          <button
            className="perigo"
            disabled={!!enviando || !tablet.cadastrado_em || !tablet.ativo}
            onClick={() => {
              if (confirm(`Tocar o alarme no tablet de ${tablet.nome_acs}? Ele toca no volume máximo por até 3 minutos.`)) enviar("alarme");
            }}
          >
            🔔 Tocar alarme
          </button>
        ) : (
          <button className="perigo" disabled={!!enviando} onClick={() => enviar("parar_alarme")}>
            🔕 Parar alarme
          </button>
        )}
      </div>
      {pedidoAberto && (
        <p className="suave pequeno">
          Aguardando a foto ({ROTULO_STATUS[pedidoAberto.status].toLowerCase()}, pedida às {hora(pedidoAberto.criado_em)}).{" "}
          <button className="link" onClick={() => cancelar(pedidoAberto)}>Cancelar pedido</button>
        </p>
      )}
      {!noExpediente && <p className="suave pequeno">Fora do expediente o pedido de foto fica desativado. O alarme continua disponível para achar tablet perdido.</p>}
      {erro && <p className="erro">{erro}</p>}

      <h3>Fotos</h3>
      {fotos.length === 0 ? (
        <p className="suave">Nenhuma foto ainda.</p>
      ) : (
        <div className="fotos">
          {fotos.map((f) => (
            <button key={f.id} className="miniatura" onClick={() => setAmpliada(f)} title={dataHora(f.tirada_em ?? f.criado_em)}>
              {f.url ? <img src={f.url} alt={`Foto de ${dataHora(f.criado_em)}`} /> : "?"}
              <span>{hora(f.tirada_em ?? f.criado_em)}</span>
            </button>
          ))}
        </div>
      )}

      <h3>Histórico de comandos</h3>
      {comandos.length === 0 ? (
        <p className="suave">Nenhum comando enviado.</p>
      ) : (
        <ul className="historico">
          {comandos.map((c) => (
            <li key={c.id}>
              <span>{ROTULO_TIPO[c.tipo]}</span>
              <span className={`status status-${c.status}`}>{ROTULO_STATUS[c.status]}</span>
              <span className="suave pequeno">
                {dataHora(c.criado_em)}
                {c.detalhe ? ` · ${c.detalhe}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      {ampliada && (
        <div className="modal" onClick={() => setAmpliada(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            {ampliada.url && <img src={ampliada.url} alt="Foto ampliada" />}
            <figcaption>
              {tablet.nome_acs} · {dataHora(ampliada.tirada_em ?? ampliada.criado_em)}
              {ampliada.lat != null && ampliada.lng != null && (
                <>
                  {" · "}
                  <a href={`https://www.google.com/maps?q=${ampliada.lat},${ampliada.lng}`} target="_blank" rel="noreferrer">
                    local da foto{ampliada.precisao != null ? ` (±${Math.round(ampliada.precisao)} m)` : ""} ↗
                  </a>
                </>
              )}
              <button className="link" onClick={() => setAmpliada(null)}>Fechar</button>
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}
