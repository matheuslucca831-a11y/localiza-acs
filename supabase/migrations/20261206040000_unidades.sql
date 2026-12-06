-- =====================================================================
-- Localiza ACS | 005 — Unidades de saúde com localização
-- Rodar depois do 20261206030000_sem_internet_e_eventos.sql
--
--  * unidades: nome, telefone, endereço e coordenadas (OpenStreetMap; o
--    administrador confere/ajusta no mapa do painel)
--  * tablets.unidade_id: o tablet fica vinculado à unidade; o campo texto
--    tablets.unidade passa a ser preenchido automaticamente com o nome
-- =====================================================================

create table if not exists public.unidades (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null unique check (length(trim(nome)) between 2 and 120),
  telefone           text check (length(telefone) <= 80),
  endereco           text check (length(endereco) <= 200),
  lat                double precision check (lat between -90 and 90),
  lng                double precision check (lng between -180 and 180),
  -- false = posição aproximada (veio da busca por endereço); true = conferida no mapa pelo administrador
  posicao_conferida  boolean not null default false,
  ativa              boolean not null default true,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

alter table public.tablets add column if not exists unidade_id uuid references public.unidades(id) on delete set null;
create index if not exists tablets_unidade_id_idx on public.tablets (unidade_id);

-- O nome da unidade no tablet acompanha o cadastro (o app e a tablet-api continuam usando o texto)
create or replace function public.tg_tablets_nome_unidade() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unidade_id is not null then
    select nome into new.unidade from unidades where id = new.unidade_id;
  end if;
  return new;
end $$;
drop trigger if exists tablets_nome_unidade on public.tablets;
create trigger tablets_nome_unidade before insert or update of unidade_id on public.tablets
  for each row execute function public.tg_tablets_nome_unidade();

create or replace function public.tg_unidades_renomear() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  if new.nome is distinct from old.nome then
    update tablets set unidade = new.nome where unidade_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists unidades_renomear on public.unidades;
create trigger unidades_renomear before update on public.unidades
  for each row execute function public.tg_unidades_renomear();

-- Auditoria
create or replace function public.tg_unidades_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pela_edge_function() then return null; end if;
  perform registrar_auditoria(
    case tg_op when 'INSERT' then 'Unidade cadastrada' when 'DELETE' then 'Unidade removida' else 'Unidade alterada' end,
    'unidade', coalesce(new.id, old.id)::text, coalesce(new.nome, old.nome),
    case tg_op when 'UPDATE' then diferenca(to_jsonb(old), to_jsonb(new), array['atualizado_em']) else null end);
  return null;
end $$;
drop trigger if exists unidades_auditoria on public.unidades;
create trigger unidades_auditoria after insert or update or delete on public.unidades
  for each row execute function public.tg_unidades_auditoria();

-- Regras de acesso: quem está liberado vê; só o administrador cadastra/altera
alter table public.unidades enable row level security;
drop policy if exists unidades_ler   on public.unidades;
drop policy if exists unidades_criar on public.unidades;
drop policy if exists unidades_admin on public.unidades;
create policy unidades_ler   on public.unidades for select to authenticated using (usuario_ativo());
create policy unidades_criar on public.unidades for insert to authenticated with check (is_admin());
create policy unidades_admin on public.unidades for update to authenticated using (is_admin()) with check (is_admin());

revoke all on public.unidades from anon, authenticated;
grant select on public.unidades to authenticated;
grant insert (nome, telefone, endereco, lat, lng, posicao_conferida, ativa) on public.unidades to authenticated;
grant update (nome, telefone, endereco, lat, lng, posicao_conferida, ativa) on public.unidades to authenticated;
grant all on public.unidades to service_role;
grant update (unidade_id) on public.tablets to authenticated;
grant insert (unidade_id) on public.tablets to authenticated;

-- ======================= UNIDADES DE SÃO SEBASTIÃO ====================
-- Coordenadas aproximadas do OpenStreetMap (© colaboradores do OpenStreetMap, ODbL).
-- Confira cada uma no painel (Administração > Unidades) e ajuste clicando no mapa.
insert into public.unidades (nome, telefone, endereco, lat, lng) values
  ('Centro Municipal de Infectologia (CEMIN)', '(12) 3891-4992 / 4983', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Consultório de Prótese – LRPD', '(12) 3891-4967', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Centro de Especialidades Odontológicas (CEO)', '(12) 3891-4967', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Centro de Incentivo ao Aleitamento Materno (CIAMA)', '(12) 3891-4957', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('CIAMA Boiçucanga', '(12) 3865-8087', 'Av. Walkir Vergani, 878, Boiçucanga (1º andar)', -23.783609, -45.628434),
  ('Centro Gestacional Harmonia para a Vida (CIAMA)', '(12) 99185-1134', 'Quiosque 2 da Avenida da Praia, Centro', null, null),
  ('Centro de Saúde de Boiçucanga Dr. Arno Sens', '(12) 3865-1532', 'Rua Tropicanga, 22, Boiçucanga', -23.776523, -45.612739),
  ('Centro de Reabilitação Boiçucanga', '(12) 3865-4008 / (12) 99793-8986', 'Av. Walkir Vergani, 878, Boiçucanga (1º andar)', -23.783609, -45.628434),
  ('Centro de Reabilitação Topolândia', '(12) 3891-4910', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Centro de Saúde de Topolândia Josiane Pereira de Jesus', '(12) 3891-4925', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Centro de Saúde Enseada', '(12) 3861-1100', 'Rua Maximiliano dos Santos, 60, Enseada', -23.729174, -45.423972),
  ('Centro de Saúde II Dr. Carlos Alberto Câmara Leal Oliveira', '(12) 3892-6044 / 2413 / 5050', 'Rua Marechal Floriano Peixoto, 163, Vila Amélia', null, null),
  ('CAPS AD', '(12) 3892-5936', 'Av. Machado de Assis, 1203, Canto do Mar', -23.720215, -45.430522),
  ('CAPS I', '(12) 3892-3470', 'Rua Antônio Pereira da Silva, s/nº, Topolândia', -23.81032, -45.415725),
  ('CAPS Infantil', '(12) 3893-0900', 'Rua João Cupertino Santos, 58, Centro', -23.805266, -45.402121),
  ('Hospital da Costa Sul – Boiçucanga', '(12) 3865-2040', 'Rua Imperatriz, 39, Boiçucanga', -23.783609, -45.628434),
  ('UBS Boiçucanga', '(12) 3865-3877', 'Rua Tropicanga, 22, Boiçucanga', -23.776523, -45.612739),
  ('UBS Morro do Abrigo', '(12) 3862-1812', 'Rua Bernardo Cardim Neto, 12, Morro do Abrigo', -23.759842, -45.416477),
  ('UBS Topolândia', '(12) 3891-4980', 'Av. Professor Machado Rosa, 280, Topolândia', -23.813089, -45.418525),
  ('UBS Enseada', '(12) 3861-3759', 'Rua Maximiliano dos Santos, 38, Enseada', -23.728916, -45.426134),
  ('USF Barequeçaba', '(12) 3862-7013', 'Rodovia Dr. Manoel Hipólito do Rego, 610, Barequeçaba', -23.822517, -45.433994),
  ('USF Barra do Sahy', '(12) 3863-7127', 'Rua Zeferino Marquez, 66, Vila Sahy', -23.766327, -45.691842),
  ('USF Barra do Una', '(12) 3867-1331', 'Rua Olinda, 75, Barra do Una', -23.759715, -45.765887),
  ('USF Boiçucanga I', '(12) 3865-4103', 'Rua Tropicanga, 22, Boiçucanga', -23.776523, -45.612739),
  ('USF Boiçucanga II', '(12) 3865-3877', 'Rua Tropicanga, 22, Boiçucanga', -23.776523, -45.612739),
  ('USF Boracéia', '(12) 3867-6109', 'Rodovia Manoel Hipólito do Rego, 764, Boracéia', -23.752362, -45.818187),
  ('USF Cambury I', '(12) 3865-3069', 'Rua Bandeirantes, 35, Camburi', -23.767718, -45.647986),
  ('USF Cambury II', '(12) 3865-4121', 'Rua Bandeirantes, 35, Camburi', -23.767257, -45.648002),
  ('USF Canto do Mar', '(12) 3892-5939', 'Rua João Guimarães Rosa, 35, Jaraguá', -23.722021, -45.433532),
  ('USF Centro', '(12) 3892-4331', 'Rua Prefeito Mansueto Pierotti, 486, Centro', -23.799557, -45.405783),
  ('USF Enseada I', '(12) 3861-4204', 'Rua Maximiliano Quintino dos Santos, 38, Enseada', -23.728916, -45.426134),
  ('USF Enseada II', '(12) 3861-4204', 'Rua Maximiliano Quintino dos Santos, 38, Enseada', -23.728916, -45.426134),
  ('USF Itatinga I', '(12) 3891-4975 / 3891-4994', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('USF Itatinga II', '(12) 3891-4975 / 3891-4905', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('USF Jaraguá', '(12) 3861-1838', 'Av. Dario Leite Carrijo, 2800B, Jaraguá', -23.731098, -45.446694),
  ('USF Juquehy I', '(12) 3863-2030', 'Avenida Benedito Isidoro de Moraes, 175, Juquehy', -23.766228, -45.728323),
  ('USF Juquehy II', '(12) 3863-3084', 'Rua Ladislau Serafim dos Santos, 222, Juquehy', -23.753083, -45.724543),
  ('USF Maresias I', '(12) 3865-6605', 'Rua Sebastião Romão César, 750, Maresias', -23.789467, -45.566826),
  ('USF Maresias II', '(12) 3865-7879', 'Rua Sebastião Romão César, 750, Maresias', -23.789467, -45.566826),
  ('USF Maresias III', '(12) 3865-6605', 'Rua Sebastião Romão César, 750, Maresias', -23.789467, -45.566826),
  ('USF Morro do Abrigo', '(12) 3862-1812', 'Avenida Bernardo Cardim Neto, 34, Morro do Abrigo', -23.759842, -45.416477),
  ('USF Olaria', '(12) 3892-1060', 'Rua Antônio Pereira da Silva, 340, Topolândia', -23.81032, -45.415725),
  ('USF Paúba', '(12) 3865-7879', 'Rua Bragança Paulista, 180, Paúba', -23.802235, -45.550418),
  ('USF Pontal da Cruz', '(12) 3892-5005', 'Rua Francelízio de Oliveira Coelho Silva, 900, Pontal da Cruz', null, null),
  ('USF São Francisco', '(12) 3862-1812', 'Avenida Bernardo Cardim Neto, 34, São Francisco', -23.759842, -45.416477),
  ('USF Varadouro', '(12) 3891-4926 / 3891-4931', 'Rua Antônio Pereira da Silva, 280, Topolândia', -23.810299, -45.414912),
  ('Sede (FSPSS)', '(12) 3892-1084 / (12) 3892-1178', 'Avenida Doutor Altino Arantes, 284, Centro', -23.800817, -45.398382),
  ('Almoxarifado', 'WhatsApp (12) 99143-4347', 'Rua Benedito Ramos dos Santos, 148, Varadouro', -23.819078, -45.410569),
  ('Centro de Especialidades Costa Norte', '(12) 3861-1838', 'Rua das Hortências, 117, Jaraguá', null, null)
on conflict (nome) do nothing;

-- Vincula os tablets que já têm o nome da unidade escrito igual ao cadastro
update public.tablets t set unidade_id = u.id
from public.unidades u
where t.unidade_id is null and t.unidade is not null
  and lower(trim(t.unidade)) = lower(u.nome);
