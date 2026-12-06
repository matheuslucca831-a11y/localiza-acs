'use client';

import { Exige } from '@/lib/contextoPerfil';
import GestaoTablets from '@/components/telas/GestaoTablets';

export default function Pagina() {
  return <Exige papeis={['administrador']}><GestaoTablets /></Exige>;
}
