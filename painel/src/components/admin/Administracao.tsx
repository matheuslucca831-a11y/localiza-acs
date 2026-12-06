'use client';

import { useState } from 'react';
import { CalendarClock, FileSearch, Hospital, Settings, ShieldCheck, Users } from 'lucide-react';
import { Abas, Cabecalho } from '@/components/ui';
import AdminUsuarios from './AdminUsuarios';
import AdminExpediente from './AdminExpediente';
import AdminUnidades from './AdminUnidades';
import AdminSeguranca from './AdminSeguranca';
import AdminAuditoria from './AdminAuditoria';

const ABAS = [
  ['usuarios', 'Usuários', Users],
  ['unidades', 'Unidades', Hospital],
  ['expediente', 'Expediente padrão', CalendarClock],
  ['seguranca', 'Segurança', ShieldCheck],
  ['auditoria', 'Auditoria', FileSearch],
] as const;
type Aba = (typeof ABAS)[number][0];

export default function Administracao({ meuId }: { meuId: string }) {
  const [aba, setAba] = useState<Aba>('usuarios');
  return (
    <div className="w-full space-y-6">
      <Cabecalho icone={Settings} titulo="Administração" descricao="Acessos ao painel, unidades de saúde, expediente padrão, regras de segurança e auditoria do Localiza ACS." />
      <Abas rotulo="Seções da administração" abas={ABAS} valor={aba} onChange={setAba} />
      <div>
        {aba === 'usuarios' && <AdminUsuarios meuId={meuId} />}
        {aba === 'unidades' && <AdminUnidades />}
        {aba === 'expediente' && <AdminExpediente />}
        {aba === 'seguranca' && <AdminSeguranca />}
        {aba === 'auditoria' && <AdminAuditoria />}
      </div>
    </div>
  );
}
