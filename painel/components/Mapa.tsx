"use client";

import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { LatLngTuple } from "leaflet";
import type { Config, Ponto, Tablet } from "@/lib/tipos";
import { situacao, tempoRelativo } from "@/lib/util";

const SAO_SEBASTIAO: LatLngTuple = [-23.76, -45.41];

type Props = {
  tablets: Tablet[];
  config: Config | null;
  agora: number;
  selecionado: Tablet | null;
  rastro: Ponto[];
  onSelecionar: (id: string) => void;
};

export default function Mapa({ tablets, config, agora, selecionado, rastro, onSelecionar }: Props) {
  const comPosicao = tablets.filter((t) => t.ultima_lat !== null && t.ultima_lng !== null);

  return (
    <MapContainer center={SAO_SEBASTIAO} zoom={11} className="mapa" preferCanvas>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />

      {rastro.length > 1 && (
        <Polyline positions={rastro.map((p) => [p.lat, p.lng] as LatLngTuple)} pathOptions={{ color: "#0b6e4f", weight: 3, opacity: 0.7 }} />
      )}

      {selecionado?.ultima_lat != null && selecionado.ultima_lng != null && selecionado.ultima_precisao != null && (
        <Circle
          center={[selecionado.ultima_lat, selecionado.ultima_lng]}
          radius={selecionado.ultima_precisao}
          pathOptions={{ color: "#0b6e4f", weight: 1, fillOpacity: 0.12 }}
        />
      )}

      {comPosicao.map((t) => {
        const s = situacao(t, config, agora);
        const sel = selecionado?.id === t.id;
        return (
          <CircleMarker
            key={t.id}
            center={[t.ultima_lat!, t.ultima_lng!]}
            radius={sel ? 11 : 8}
            pathOptions={{ color: sel ? "#111" : "#fff", weight: sel ? 3 : 2, fillColor: s.cor, fillOpacity: 0.95 }}
            eventHandlers={{ click: () => onSelecionar(t.id) }}
          >
            <Tooltip direction="top" offset={[0, -8]} permanent={sel}>
              <b>{t.nome_acs}</b>
              {t.unidade ? ` — ${t.unidade}` : ""}
              <br />
              {s.rotulo} · posição {tempoRelativo(t.ultima_posicao_em, agora)}
              {t.ultima_precisao != null ? ` · ±${Math.round(t.ultima_precisao)} m` : ""}
            </Tooltip>
          </CircleMarker>
        );
      })}

      <Enquadrar selecionado={selecionado} rastro={rastro} />
    </MapContainer>
  );
}

/** Centraliza no tablet escolhido (ou no rastro dele, quando visível). */
function Enquadrar({ selecionado, rastro }: { selecionado: Tablet | null; rastro: Ponto[] }) {
  const mapa = useMap();
  const id = selecionado?.id;
  const temRastro = rastro.length > 1;

  useEffect(() => {
    if (!selecionado) return;
    if (temRastro) {
      mapa.fitBounds(rastro.map((p) => [p.lat, p.lng] as LatLngTuple), { padding: [40, 40], maxZoom: 17 });
    } else if (selecionado.ultima_lat != null && selecionado.ultima_lng != null) {
      mapa.flyTo([selecionado.ultima_lat, selecionado.ultima_lng], Math.max(mapa.getZoom(), 16), { duration: 0.8 });
    }
    // só reenquadra ao trocar de tablet ou ligar/desligar o rastro
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, temRastro]);

  return null;
}
