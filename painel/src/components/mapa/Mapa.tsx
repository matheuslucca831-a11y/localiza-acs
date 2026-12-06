'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo } from 'react';
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { iconeUnidade } from './marcadores';
import type { LatLngTuple } from 'leaflet';
import { tempoRelativo } from '@/lib/formato';
import { CORES, situacao, type Config, type Ponto, type Tablet, type Unidade } from '@/lib/tablets';

const SAO_SEBASTIAO: LatLngTuple = [-23.76, -45.41];

type Props = {
  tablets: Tablet[];
  padrao: Config | null;
  agora: number;
  selecionado: Tablet | null;
  trajeto: Ponto[];
  unidades: Unidade[];
  mostrarUnidades: boolean;
  onSelecionar: (id: string) => void;
};

/** Divide o trajeto em trechos: com internet (linha cheia) e guardados sem internet (tracejado) */
function trechos(pontos: Ponto[]) {
  const lista: { semInternet: boolean; posicoes: LatLngTuple[] }[] = [];
  for (const p of pontos) {
    const atual = lista[lista.length - 1];
    const pos: LatLngTuple = [p.lat, p.lng];
    if (!atual || atual.semInternet !== p.sem_internet) {
      // começa o trecho novo no último ponto do anterior, para a linha não ter buraco
      const anterior = atual?.posicoes[atual.posicoes.length - 1];
      lista.push({ semInternet: p.sem_internet, posicoes: anterior ? [anterior, pos] : [pos] });
    } else {
      atual.posicoes.push(pos);
    }
  }
  return lista;
}

export default function Mapa({ tablets, padrao, agora, selecionado, trajeto, unidades, mostrarUnidades, onSelecionar }: Props) {
  const comPosicao = tablets.filter((t) => t.ultima_lat !== null && t.ultima_lng !== null);
  const partes = useMemo(() => trechos(trajeto), [trajeto]);
  const unidadeDoSelecionado = selecionado?.unidade_id ? unidades.find((u) => u.id === selecionado.unidade_id) : undefined;
  const comPosicaoUnidades = unidades.filter((u) => u.ativa && u.lat != null && u.lng != null
    && (mostrarUnidades || u.id === unidadeDoSelecionado?.id));

  return (
    <MapContainer center={SAO_SEBASTIAO} zoom={11} className="size-full" preferCanvas>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />

      {comPosicaoUnidades.map((u) => {
        const destaque = u.id === unidadeDoSelecionado?.id;
        return (
          <Marker key={u.id} position={[u.lat!, u.lng!]} icon={iconeUnidade(destaque, !u.posicao_conferida)} zIndexOffset={destaque ? 500 : -500}>
            <Tooltip direction="top" offset={[0, -10]} permanent={destaque}>
              <b>{u.nome}</b>
              {u.telefone && <><br />{u.telefone}</>}
              {u.endereco && <><br /><span style={{ color: '#64748b' }}>{u.endereco}</span></>}
              {!u.posicao_conferida && <><br /><span style={{ color: '#b7791f' }}>Posição aproximada</span></>}
            </Tooltip>
          </Marker>
        );
      })}

      {unidadeDoSelecionado?.lat != null && unidadeDoSelecionado.lng != null && selecionado?.ultima_lat != null && selecionado.ultima_lng != null && (
        <Polyline positions={[[unidadeDoSelecionado.lat, unidadeDoSelecionado.lng], [selecionado.ultima_lat, selecionado.ultima_lng]]}
          pathOptions={{ color: '#334155', weight: 1.5, opacity: 0.6, dashArray: '2 6' }} />
      )}

      {partes.map((p, i) => (
        <Polyline key={i} positions={p.posicoes}
          pathOptions={p.semInternet
            ? { color: CORES.atencao, weight: 4, opacity: 0.9, dashArray: '6 8' }
            : { color: CORES.info, weight: 4, opacity: 0.75 }} />
      ))}

      {selecionado?.ultima_lat != null && selecionado.ultima_lng != null && selecionado.ultima_precisao != null && (
        <Circle center={[selecionado.ultima_lat, selecionado.ultima_lng]} radius={selecionado.ultima_precisao}
          pathOptions={{ color: CORES.info, weight: 1, fillOpacity: 0.1 }} />
      )}

      {comPosicao.map((t) => {
        const s = situacao(t, padrao, agora);
        const sel = selecionado?.id === t.id;
        return (
          <CircleMarker key={t.id} center={[t.ultima_lat!, t.ultima_lng!]} radius={sel ? 11 : 8}
            pathOptions={{ color: sel ? '#0f172a' : '#ffffff', weight: sel ? 3 : 2, fillColor: s.cor, fillOpacity: 0.95 }}
            eventHandlers={{ click: () => onSelecionar(t.id) }}>
            <Tooltip direction="top" offset={[0, -8]} permanent={sel}>
              <b>{t.nome_acs}</b>{t.unidade ? ` | ${t.unidade}` : ''}
              <br />
              {s.rotulo} | posição {tempoRelativo(t.ultima_posicao_em, agora)}
              {t.ultima_precisao != null ? ` | ±${Math.round(t.ultima_precisao)} m` : ''}
            </Tooltip>
          </CircleMarker>
        );
      })}

      <Enquadrar selecionado={selecionado} trajeto={trajeto} />
    </MapContainer>
  );
}

/** Centraliza no tablet escolhido (ou no trajeto dele, quando visível) */
function Enquadrar({ selecionado, trajeto }: { selecionado: Tablet | null; trajeto: Ponto[] }) {
  const mapa = useMap();
  const id = selecionado?.id;
  const temTrajeto = trajeto.length > 1;

  // o mapa muda de tamanho (celular/computador): recalcula
  useEffect(() => {
    const t = setTimeout(() => mapa.invalidateSize(), 200);
    return () => clearTimeout(t);
  }, [mapa]);

  useEffect(() => {
    if (!selecionado) return;
    if (temTrajeto) {
      mapa.fitBounds(trajeto.map((p) => [p.lat, p.lng] as LatLngTuple), { padding: [40, 40], maxZoom: 17 });
    } else if (selecionado.ultima_lat != null && selecionado.ultima_lng != null) {
      mapa.flyTo([selecionado.ultima_lat, selecionado.ultima_lng], Math.max(mapa.getZoom(), 16), { duration: 0.8 });
    }
    // só reenquadra ao trocar de tablet ou mostrar/esconder o trajeto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, temTrajeto]);

  return null;
}
