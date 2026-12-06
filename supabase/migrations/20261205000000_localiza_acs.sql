-- =====================================================================
-- Localiza ACS — esquema do protótipo
-- Tablets dos ACS enviam localização (só no expediente), recebem
-- comandos (pedir foto, alarme) e mandam fotos.
-- Os tablets NÃO acessam o banco direto: tudo passa pela Edge Function
-- "tablet-api", que usa a service role. O painel usa login (authenticated).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Configuração do expediente (linha única)
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id             smallint primary key default 1 check (id = 1),
  hora_inicio    time      not null default '07:00',
  hora_fim       time      not null default '17:00',
  dias           smallint[] not null default '{1,2,3,4,5}',  -- 1=segunda ... 7=domingo
  intervalo_seg  int       not null default 30 check (intervalo_seg between 10 and 600),
  fuso           text      not null default 'America/Sao_Paulo',
  atualizado_em  timestamptz not null default now()
);
insert into public.config (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Tablets
-- ---------------------------------------------------------------------
create table if not exists public.tablets (
  id                  uuid primary key default gen_random_uuid(),
  nome_acs            text not null,
  unidade             text,
  microarea           text,
  patrimonio          text,
  ativo               boolean not null default true,

  -- cadastro: o painel gera um código de 6 caracteres; o tablet troca o
  -- código por um token (guardamos só o hash do token)
  codigo_cadastro     text unique,
  codigo_expira_em    timestamptz,
  token_hash          text unique,
  cadastrado_em       timestamptz,

  -- estado mais recente (atualizado a cada sincronização)
  ultimo_contato      timestamptz,
  ultima_lat          double precision,
  ultima_lng          double precision,
  ultima_precisao     real,
  ultima_posicao_em   timestamptz,
  bateria             smallint,
  carregando          boolean,
  gps_ativo           boolean,
  pontos_na_fila      int,
  versao_app          text,
  modelo              text,

  criado_em           timestamptz not null default now()
);
create index if not exists tablets_unidade_idx on public.tablets (unidade);

-- ---------------------------------------------------------------------
-- Histórico de posições
-- ---------------------------------------------------------------------
create table if not exists public.localizacoes (
  id            bigint generated always as identity primary key,
  tablet_id     uuid not null references public.tablets(id) on delete cascade,
  lat           double precision not null,
  lng           double precision not null,
  precisao      real,              -- metros (raio de 68% de confiança)
  altitude      real,
  velocidade    real,              -- m/s
  direcao       real,              -- graus
  capturado_em  timestamptz not null,
  recebido_em   timestamptz not null default now()
);
create index if not exists localizacoes_tablet_tempo_idx
  on public.localizacoes (tablet_id, capturado_em desc);

-- ---------------------------------------------------------------------
-- Comandos enviados do painel para o tablet
-- ---------------------------------------------------------------------
create table if not exists public.comandos (
  id            uuid primary key default gen_random_uuid(),
  tablet_id     uuid not null references public.tablets(id) on delete cascade,
  tipo          text not null check (tipo in ('foto', 'alarme', 'parar_alarme')),
  status        text not null default 'pendente'
                check (status in ('pendente', 'entregue', 'concluido', 'recusado', 'expirado')),
  detalhe       text,
  criado_por    uuid references auth.users(id) default auth.uid(),
  criado_em     timestamptz not null default now(),
  expira_em     timestamptz not null default now() + interval '10 minutes',
  entregue_em   timestamptz,
  concluido_em  timestamptz
);
create index if not exists comandos_tablet_status_idx
  on public.comandos (tablet_id, status, criado_em);

-- ---------------------------------------------------------------------
-- Fotos recebidas
-- ---------------------------------------------------------------------
create table if not exists public.fotos (
  id           uuid primary key default gen_random_uuid(),
  tablet_id    uuid not null references public.tablets(id) on delete cascade,
  comando_id   uuid references public.comandos(id) on delete set null,
  caminho      text not null,           -- caminho no bucket "fotos"
  lat          double precision,
  lng          double precision,
  precisao     real,
  tirada_em    timestamptz,
  criado_em    timestamptz not null default now()
);
create index if not exists fotos_tablet_idx on public.fotos (tablet_id, criado_em desc);

-- ---------------------------------------------------------------------
-- Storage: bucket privado para as fotos
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 6291456, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "painel ve fotos" on storage.objects;
create policy "painel ve fotos" on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos');

-- ---------------------------------------------------------------------
-- RLS: só usuários logados no painel. Tablets usam a Edge Function.
-- (No protótipo, todo usuário logado é "controlador". Desative o
--  cadastro aberto em Authentication > Providers > Email e crie os
--  usuários manualmente.)
-- ---------------------------------------------------------------------
alter table public.config       enable row level security;
alter table public.tablets      enable row level security;
alter table public.localizacoes enable row level security;
alter table public.comandos     enable row level security;
alter table public.fotos        enable row level security;

drop policy if exists "painel le config"     on public.config;
drop policy if exists "painel altera config" on public.config;
create policy "painel le config"     on public.config for select to authenticated using (true);
create policy "painel altera config" on public.config for update to authenticated using (true) with check (true);

drop policy if exists "painel le tablets"     on public.tablets;
drop policy if exists "painel cria tablets"   on public.tablets;
drop policy if exists "painel altera tablets" on public.tablets;
create policy "painel le tablets"     on public.tablets for select to authenticated using (true);
create policy "painel cria tablets"   on public.tablets for insert to authenticated with check (true);
create policy "painel altera tablets" on public.tablets for update to authenticated using (true) with check (true);

drop policy if exists "painel le localizacoes" on public.localizacoes;
create policy "painel le localizacoes" on public.localizacoes for select to authenticated using (true);

drop policy if exists "painel le comandos"   on public.comandos;
drop policy if exists "painel cria comandos" on public.comandos;
create policy "painel le comandos"   on public.comandos for select to authenticated using (true);
create policy "painel cria comandos" on public.comandos for insert to authenticated
  with check (status = 'pendente' and criado_por = auth.uid());

drop policy if exists "painel le fotos" on public.fotos;
create policy "painel le fotos" on public.fotos for select to authenticated using (true);

-- Obs.: o painel enxerga token_hash, mas é só o SHA-256 de um token
-- aleatório de 256 bits — não dá para usar. O painel zera esse campo
-- ao gerar um novo código, o que derruba a instalação antiga.

-- ---------------------------------------------------------------------
-- Realtime: o painel escuta mudanças nessas tabelas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['tablets', 'comandos', 'fotos'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Retenção: apaga posições com mais de 90 dias.
-- Para rodar todo dia, ative a extensão pg_cron e descomente:
--   select cron.schedule('limpa-localizacoes', '15 3 * * *',
--                        $$select public.limpar_localizacoes_antigas()$$);
-- ---------------------------------------------------------------------
create or replace function public.limpar_localizacoes_antigas()
returns void language sql security definer set search_path = public as $$
  delete from public.localizacoes where capturado_em < now() - interval '90 days';
$$;
revoke execute on function public.limpar_localizacoes_antigas() from public, anon, authenticated;
