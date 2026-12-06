'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { iconeUnidade } from '@/components/mapa/marcadores';

const SAO_SEBASTIAO: [number, number] = [-23.76, -45.41];

/** Mapa pequeno: clique para colocar a unidade no lugar certo (ou arraste o marcador) */
export default function SeletorPosicao({ lat, lng, onChange }: { lat: number | null; lng: number | null; onChange: (lat: number, lng: number) => void }) {
  const tem = lat != null && lng != null;
  return (
    <div className="mapa-caixa h-72 overflow-hidden rounded-2xl border border-linha">
      <MapContainer center={tem ? [lat!, lng!] : SAO_SEBASTIAO} zoom={tem ? 18 : 11} className="size-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
        {tem && (
          <Marker position={[lat!, lng!]} icon={iconeUnidade(true)} draggable
            eventHandlers={{ dragend: (e) => { const p = e.target.getLatLng(); onChange(p.lat, p.lng); } }} />
        )}
        <Cliques onChange={onChange} />
        <Recentrar lat={lat} lng={lng} />
      </MapContainer>
    </div>
  );
}

function Cliques({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onChange(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Recentrar({ lat, lng }: { lat: number | null; lng: number | null }) {
  const mapa = useMap();
  useEffect(() => {
    const t = setTimeout(() => mapa.invalidateSize(), 250);
    return () => clearTimeout(t);
  }, [mapa]);
  useEffect(() => {
    if (lat != null && lng != null && !mapa.getBounds().contains([lat, lng])) mapa.setView([lat, lng], Math.max(mapa.getZoom(), 17));
  }, [lat, lng, mapa]);
  return null;
}
