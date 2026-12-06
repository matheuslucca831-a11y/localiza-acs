import L from 'leaflet';

/** Ícone das unidades de saúde no mapa (quadrado com cruz, para não confundir com os tablets) */
export function iconeUnidade(destaque = false, aproximada = false) {
  const cor = destaque ? '#004aad' : '#334155';
  const tamanho = destaque ? 26 : 20;
  return L.divIcon({
    className: '',
    iconSize: [tamanho, tamanho],
    iconAnchor: [tamanho / 2, tamanho / 2],
    html: `<div style="width:${tamanho}px;height:${tamanho}px;border-radius:6px;background:#fff;border:2px ${aproximada ? 'dashed' : 'solid'} ${cor};
      display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,.25);color:${cor};font-weight:900;
      font-size:${destaque ? 16 : 13}px;line-height:1;font-family:system-ui">+</div>`,
  });
}
