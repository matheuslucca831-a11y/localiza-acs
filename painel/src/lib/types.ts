/** Quem usa o painel */
export type Papel = 'administrador' | 'coordenador';

export type Perfil = {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
};

export const PAPEIS: Record<Papel, { rotulo: string; descricao: string }> = {
  administrador: {
    rotulo: 'Administrador',
    descricao: 'Tudo: mapa, comandos, tablets, expediente, usuários, segurança e auditoria.',
  },
  coordenador: {
    rotulo: 'Coordenador',
    descricao: 'Acompanha o mapa, pede foto, toca o alarme e vê o trajeto. Não cadastra nem administra.',
  },
};
