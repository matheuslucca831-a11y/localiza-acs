import { BarChart3, MapPinned, Settings, Tablet, UserCog, type LucideIcon } from 'lucide-react';
import { type Papel } from './types';

export type Rota = {
  path: string;
  titulo: string;
  descricao: string;
  icone: LucideIcon;
  papeis: Papel[];
  /** Rótulo curto da barra inferior no celular */
  curto?: string;
  /** Começa um novo grupo no menu */
  grupo?: string;
};

const TODOS: Papel[] = ['administrador', 'coordenador'];

export const ROTAS: Rota[] = [
  { path: '/mapa', titulo: 'Mapa', descricao: 'Onde está cada tablet agora, foto, alarme e trajeto.', icone: MapPinned, papeis: TODOS },
  { path: '/resumo', titulo: 'Resumo mensal', curto: 'Resumo', descricao: 'Horas em campo, distância e tempo sem internet por funcionário.', icone: BarChart3, papeis: TODOS },
  { path: '/tablets', titulo: 'Tablets', descricao: 'Cadastro dos tablets, códigos e expediente de cada funcionário.', icone: Tablet, papeis: ['administrador'], grupo: 'Gestão' },
  { path: '/administracao', titulo: 'Administração', curto: 'Admin', descricao: 'Usuários, unidades, expediente padrão, segurança e auditoria.', icone: Settings, papeis: ['administrador'] },
  { path: '/conta', titulo: 'Minha conta', curto: 'Conta', descricao: 'Senha, verificação em duas etapas e aparelhos.', icone: UserCog, papeis: TODOS, grupo: 'Conta' },
];

export const rotasDo = (papel: Papel) => ROTAS.filter((r) => r.papeis.includes(papel));
