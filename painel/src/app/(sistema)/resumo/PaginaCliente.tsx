'use client';

import { Exige } from '@/lib/contextoPerfil';
import ResumoMensal from '@/components/telas/ResumoMensal';

export default function Pagina() {
  return <Exige papeis={['administrador', 'coordenador']}><ResumoMensal /></Exige>;
}
