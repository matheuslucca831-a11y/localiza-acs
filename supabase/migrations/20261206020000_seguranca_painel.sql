-- =====================================================================
-- Localiza ACS | 003 — Segurança do painel no padrão SIGER RH
-- Rodar depois de 20261205000000_localiza_acs.sql e 20261206000000_expediente_por_tablet_e_cancelamento.sql
--
-- Papéis do painel:
--   administrador  tudo: mapa, comandos, tablets, expediente, usuários, segurança e auditoria
--   coordenador    mapa, pedir foto, alarme e trajeto (não cadastra nem administra)
--
-- Segurança (resumo):
--   * Toda regra de acesso fica no banco (RLS + funções security definer); a tela só obedece.
--   * Acesso só com verificação em duas etapas (aal2) e depois de trocar a senha inicial.
--   * O histórico de posições NÃO é lido direto: só pela função trajeto(), que registra
--     na auditoria quem consultou o trajeto de quem (LGPD).
--   * Auditoria somente leitura: ninguém altera nem apaga.
--   * Sem login (anon): nenhum privilégio. Os tablets continuam usando só a Edge Function tablet-api.
--
-- Depois de rodar este arquivo, rode o supabase/primeiro_acesso.sql com o seu e-mail.
-- =====================================================================

create extension if not exists pgcrypto;

-- ====================== CONFIGURAÇÃO DE SEGURANÇA =====================
create table if not exists public.seguranca_config (
  id                   boolean primary key default true check (id),   -- uma linha só
  exigir_mfa           boolean not null default true,
  minutos_inatividade  int not null default 60 check (minutos_inatividade between 5 and 480),
  atualizado_em        timestamptz not null default now()
);
insert into public.seguranca_config default values on conflict (id) do nothing;

-- ============================== PERFIS ================================
create table if not exists public.perfis (
  id                 uuid primary key references auth.users(id) on delete cascade,
  nome               text not null check (length(trim(nome)) between 2 and 150),
  email              text not null,
  papel              text not null default 'coordenador' check (papel in ('administrador', 'coordenador')),
  ativo              boolean not null default true,
  deve_trocar_senha  boolean not null default true,
  senha_trocada_em   timestamptz,
  ultimo_acesso_em   timestamptz,
  criado_em          timestamptz not null default now()
);

-- ======================= FUNÇÕES DE APOIO (RLS) =======================
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2'
      or not coalesce((select exigir_mfa from seguranca_config), true);
$$;

-- "Liberado" = ativo, já trocou a senha inicial e passou pela verificação em duas etapas
create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis
                 where id = auth.uid() and ativo and not deve_trocar_senha and mfa_ok());
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis
                 where id = auth.uid() and ativo and not deve_trocar_senha and papel = 'administrador' and mfa_ok());
$$;

-- O que o painel precisa saber logo depois do login (antes de liberar as telas)
create or replace function public.minha_seguranca() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ativo', p.ativo,
    'papel', p.papel,
    'deve_trocar_senha', p.deve_trocar_senha,
    'mfa_exigido', coalesce(c.exigir_mfa, true),
    'mfa_ok', mfa_ok(),
    'minutos_inatividade', coalesce(c.minutos_inatividade, 60),
    'perfil', json_build_object('id', p.id, 'nome', p.nome, 'email', p.email, 'papel', p.papel, 'ativo', p.ativo))
  from perfis p
  left join seguranca_config c on true
  where p.id = auth.uid();
$$;

-- A Edge Function (chave secreta) e a tablet-api não geram auditoria de "usuário"
create or replace function public.pela_edge_function() returns boolean
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'service_role'
      or coalesce(current_setting('role', true), '') = 'service_role';
$$;

-- ============================== AUDITORIA =============================
create table if not exists public.auditoria (
  id            bigint generated always as identity primary key,
  criado_em     timestamptz not null default now(),
  usuario_id    uuid,
  usuario_nome  text,
  acao          text not null,
  alvo_tipo     text,
  alvo_id       text,
  alvo_nome     text,
  detalhe       jsonb
);
create index if not exists auditoria_data_idx on public.auditoria (criado_em desc);
create index if not exists auditoria_alvo_idx on public.auditoria (alvo_tipo, alvo_id);

create or replace function public.tg_auditoria_imutavel() returns trigger
language plpgsql as $$
begin
  raise exception 'A auditoria não pode ser alterada nem apagada';
end $$;
drop trigger if exists auditoria_imutavel on public.auditoria;
create trigger auditoria_imutavel before update or delete on public.auditoria
  for each row execute function public.tg_auditoria_imutavel();

create or replace function public.registrar_auditoria(p_acao text, p_alvo_tipo text default null, p_alvo_id text default null,
                                                      p_alvo_nome text default null, p_detalhe jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into auditoria (usuario_id, usuario_nome, acao, alvo_tipo, alvo_id, alvo_nome, detalhe)
  values (auth.uid(), coalesce((select nome from perfis where id = auth.uid()), 'Sistema'),
          p_acao, p_alvo_tipo, p_alvo_id, p_alvo_nome, p_detalhe);
$$;

create or replace function public.diferenca(p_antes jsonb, p_depois jsonb, p_ignorar text[] default '{}')
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_object('antes', p_antes->k, 'depois', p_depois->k)), '{}'::jsonb)
  from jsonb_object_keys(coalesce(p_depois, p_antes)) k
  where not (k = any(p_ignorar)) and (p_antes->k) is distinct from (p_depois->k);
$$;

-- ---- perfis: proteção (sempre 1 administrador; ninguém rebaixa a si mesmo) e auditoria
create or replace function public.tg_perfis_protecao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.id = auth.uid() and (tg_op = 'DELETE' or new.papel <> old.papel or not new.ativo) then
    raise exception 'Você não pode mudar o seu próprio tipo de acesso nem desativar a si mesmo';
  end if;
  if (tg_op = 'DELETE' and old.papel = 'administrador' and old.ativo)
     or (tg_op = 'UPDATE' and old.papel = 'administrador' and old.ativo and (new.papel <> 'administrador' or not new.ativo)) then
    if not exists (select 1 from perfis where papel = 'administrador' and ativo and id <> old.id) then
      raise exception 'O sistema precisa de pelo menos um administrador ativo';
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists perfis_protecao on public.perfis;
create trigger perfis_protecao before update or delete on public.perfis
  for each row execute function public.tg_perfis_protecao();

create or replace function public.tg_perfis_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if pela_edge_function() then return null; end if;   -- a Edge Function registra ela mesma
  if tg_op = 'INSERT' then
    perform registrar_auditoria('Acesso criado', 'perfil', new.id::text, new.nome, jsonb_build_object('papel', new.papel));
  elsif tg_op = 'DELETE' then
    perform registrar_auditoria('Acesso removido', 'perfil', old.id::text, old.nome, null);
  else
    d := diferenca(to_jsonb(old), to_jsonb(new), array['ultimo_acesso_em','senha_trocada_em','deve_trocar_senha']);
    if d <> '{}'::jsonb then
      perform registrar_auditoria(
        case when old.ativo and not new.ativo then 'Acesso desativado'
             when not old.ativo and new.ativo then 'Acesso reativado'
             else 'Acesso alterado' end,
        'perfil', new.id::text, new.nome, d);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists perfis_auditoria on public.perfis;
create trigger perfis_auditoria after insert or update or delete on public.perfis
  for each row execute function public.tg_perfis_auditoria();

-- ---- configurações
create or replace function public.tg_seguranca_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  perform registrar_auditoria('Segurança alterada', 'configuracao', null, null,
    diferenca(to_jsonb(old), to_jsonb(new), array['atualizado_em']));
  return new;
end $$;
drop trigger if exists seguranca_auditoria on public.seguranca_config;
create trigger seguranca_auditoria before update on public.seguranca_config
  for each row execute function public.tg_seguranca_auditoria();

create or replace function public.tg_config_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  if not pela_edge_function() then
    perform registrar_auditoria('Expediente padrão alterado', 'configuracao', null, null,
      diferenca(to_jsonb(old), to_jsonb(new), array['atualizado_em']));
  end if;
  return new;
end $$;
drop trigger if exists config_auditoria on public.config;
create trigger config_auditoria before update on public.config
  for each row execute function public.tg_config_auditoria();

-- ---- tablets: cadastro, expediente, novo código, desativar (as atualizações do próprio tablet não entram)
create or replace function public.tg_tablets_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if pela_edge_function() then return null; end if;
  if tg_op = 'INSERT' then
    perform registrar_auditoria('Tablet cadastrado', 'tablet', new.id::text, new.nome_acs,
      jsonb_build_object('unidade', new.unidade, 'microarea', new.microarea));
  elsif tg_op = 'DELETE' then
    perform registrar_auditoria('Tablet removido', 'tablet', old.id::text, old.nome_acs, null);
  else
    d := diferenca(to_jsonb(old), to_jsonb(new), array[
      'ultimo_contato','ultima_lat','ultima_lng','ultima_precisao','ultima_posicao_em','bateria','carregando',
      'gps_ativo','pontos_na_fila','versao_app','modelo','token_hash','codigo_cadastro','codigo_expira_em','cadastrado_em']);
    if new.codigo_cadastro is not null and new.codigo_cadastro is distinct from old.codigo_cadastro then
      perform registrar_auditoria('Novo código de cadastro gerado', 'tablet', new.id::text, new.nome_acs, null);
    end if;
    if d <> '{}'::jsonb then
      perform registrar_auditoria(
        case when old.ativo and not new.ativo then 'Tablet desativado'
             when not old.ativo and new.ativo then 'Tablet reativado'
             when d ?| array['exp_inicio','exp_fim','exp_dias'] then 'Expediente do funcionário alterado'
             else 'Tablet alterado' end,
        'tablet', new.id::text, new.nome_acs, d);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists tablets_auditoria on public.tablets;
create trigger tablets_auditoria after insert or update or delete on public.tablets
  for each row execute function public.tg_tablets_auditoria();

-- ---- comandos: quem pediu foto, tocou alarme ou cancelou
create or replace function public.tg_comandos_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  if pela_edge_function() then return null; end if;
  select nome_acs into v_nome from tablets where id = new.tablet_id;
  if tg_op = 'INSERT' then
    perform registrar_auditoria(
      case new.tipo when 'foto' then 'Pediu foto' when 'alarme' then 'Tocou o alarme' else 'Parou o alarme' end,
      'tablet', new.tablet_id::text, v_nome, null);
  elsif new.status = 'cancelado' and old.status <> 'cancelado' then
    perform registrar_auditoria('Cancelou pedido de foto', 'tablet', new.tablet_id::text, v_nome, null);
  end if;
  return null;
end $$;
drop trigger if exists comandos_auditoria on public.comandos;
create trigger comandos_auditoria after insert or update on public.comandos
  for each row execute function public.tg_comandos_auditoria();

-- ---- login e troca de senha (vêm do próprio Supabase Auth)
create or replace function public.tg_auth_eventos() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  select nome into v_nome from perfis where id = new.id;
  if v_nome is null then return new; end if;
  if new.last_sign_in_at is distinct from old.last_sign_in_at and new.last_sign_in_at is not null then
    update perfis set ultimo_acesso_em = new.last_sign_in_at where id = new.id;
    insert into auditoria (usuario_id, usuario_nome, acao, alvo_tipo, alvo_id, alvo_nome)
    values (new.id, v_nome, 'Entrou no painel', 'perfil', new.id::text, v_nome);
  end if;
  if new.encrypted_password is distinct from old.encrypted_password then
    update perfis set deve_trocar_senha = false, senha_trocada_em = now() where id = new.id;
    insert into auditoria (usuario_id, usuario_nome, acao, alvo_tipo, alvo_id, alvo_nome)
    values (new.id, v_nome, 'Senha alterada', 'perfil', new.id::text, v_nome);
  end if;
  return new;
end $$;
drop trigger if exists localiza_auth_eventos on auth.users;
create trigger localiza_auth_eventos after update on auth.users
  for each row execute function public.tg_auth_eventos();

-- Derruba as sessões abertas de alguém (Edge Function, ao desativar ou redefinir senha)
create or replace function public.encerrar_sessoes(p_usuario uuid) returns void
language plpgsql security definer set search_path = auth, public as $$
begin
  delete from auth.refresh_tokens where user_id = p_usuario::text;
  delete from auth.sessions where user_id = p_usuario;
end $$;

-- ================= TRAJETO (única forma de ler o histórico) ===========
-- Devolve os pontos de um tablet a partir de um momento (no máximo 24 h)
-- e registra na auditoria quem consultou.
drop function if exists public.trajeto(uuid, timestamptz);
create or replace function public.trajeto(p_tablet uuid, p_desde timestamptz)
returns table (lat double precision, lng double precision, precisao real, capturado_em timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  if not usuario_ativo() then
    raise exception 'Acesso não liberado' using errcode = '42501';
  end if;
  select nome_acs into v_nome from tablets where id = p_tablet;
  if v_nome is null then
    raise exception 'Tablet não encontrado';
  end if;
  perform registrar_auditoria('Consultou trajeto', 'tablet', p_tablet::text, v_nome,
    jsonb_build_object('desde', p_desde));
  return query
    select l.lat, l.lng, l.precisao, l.capturado_em
    from localizacoes l
    where l.tablet_id = p_tablet
      and l.capturado_em >= greatest(p_desde, now() - interval '24 hours')
    order by l.capturado_em
    limit 5000;
end $$;

-- ======================== REGRAS DE ACESSO (RLS) ======================
alter table public.seguranca_config enable row level security;
alter table public.perfis           enable row level security;
alter table public.auditoria        enable row level security;

-- remove as políticas antigas (qualquer usuário logado)
drop policy if exists "painel le config"       on public.config;
drop policy if exists "painel altera config"   on public.config;
drop policy if exists "painel le tablets"      on public.tablets;
drop policy if exists "painel cria tablets"    on public.tablets;
drop policy if exists "painel altera tablets"  on public.tablets;
drop policy if exists "painel le localizacoes" on public.localizacoes;
drop policy if exists "painel le comandos"     on public.comandos;
drop policy if exists "painel cria comandos"   on public.comandos;
drop policy if exists "painel cancela comandos" on public.comandos;
drop policy if exists "painel le fotos"        on public.fotos;
drop policy if exists "painel ve fotos"        on storage.objects;

drop policy if exists config_ler     on public.config;
drop policy if exists config_admin   on public.config;
create policy config_ler   on public.config for select to authenticated using (usuario_ativo());
create policy config_admin on public.config for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists tablets_ler    on public.tablets;
drop policy if exists tablets_criar  on public.tablets;
drop policy if exists tablets_admin  on public.tablets;
create policy tablets_ler   on public.tablets for select to authenticated using (usuario_ativo());
create policy tablets_criar on public.tablets for insert to authenticated with check (is_admin());
create policy tablets_admin on public.tablets for update to authenticated using (is_admin()) with check (is_admin());
-- localizacoes: sem política => ninguém lê direto (só pela função trajeto)

drop policy if exists comandos_ler      on public.comandos;
drop policy if exists comandos_criar    on public.comandos;
drop policy if exists comandos_cancelar on public.comandos;
create policy comandos_ler      on public.comandos for select to authenticated using (usuario_ativo());
create policy comandos_criar    on public.comandos for insert to authenticated
  with check (usuario_ativo() and status = 'pendente' and criado_por = auth.uid());
create policy comandos_cancelar on public.comandos for update to authenticated
  using (usuario_ativo() and status in ('pendente', 'entregue')) with check (status = 'cancelado');

drop policy if exists fotos_ler on public.fotos;
create policy fotos_ler on public.fotos for select to authenticated using (usuario_ativo());

drop policy if exists fotos_abrir on storage.objects;
create policy fotos_abrir on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.usuario_ativo());

drop policy if exists seguranca_ler   on public.seguranca_config;
drop policy if exists seguranca_admin on public.seguranca_config;
create policy seguranca_ler   on public.seguranca_config for select to authenticated using (is_admin());
create policy seguranca_admin on public.seguranca_config for update to authenticated using (is_admin()) with check (is_admin());

-- Perfis: cada um lê o próprio; o administrador lê e altera (criar só pela Edge Function)
drop policy if exists perfis_ler   on public.perfis;
drop policy if exists perfis_admin on public.perfis;
create policy perfis_ler   on public.perfis for select to authenticated using (id = auth.uid() or is_admin());
create policy perfis_admin on public.perfis for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists auditoria_ler on public.auditoria;
create policy auditoria_ler on public.auditoria for select to authenticated using (is_admin());

-- ======================= PRIVILÉGIOS (defesa extra) ====================
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to authenticated;

grant select on public.config, public.tablets, public.comandos, public.fotos,
                public.perfis, public.auditoria, public.seguranca_config to authenticated;
grant update (hora_inicio, hora_fim, dias, intervalo_seg) on public.config to authenticated;
grant insert (nome_acs, unidade, microarea, patrimonio, codigo_cadastro, codigo_expira_em, exp_inicio, exp_fim, exp_dias)
  on public.tablets to authenticated;
grant update (nome_acs, unidade, microarea, patrimonio, ativo, codigo_cadastro, codigo_expira_em, token_hash, cadastrado_em,
              exp_inicio, exp_fim, exp_dias) on public.tablets to authenticated;
grant insert (tablet_id, tipo) on public.comandos to authenticated;
grant update (status, detalhe, concluido_em) on public.comandos to authenticated;
grant update (nome, papel) on public.perfis to authenticated;
grant update (exigir_mfa, minutos_inatividade) on public.seguranca_config to authenticated;

grant execute on function public.minha_seguranca()                to authenticated;
grant execute on function public.usuario_ativo()                  to authenticated;
grant execute on function public.is_admin()                       to authenticated;
grant execute on function public.mfa_ok()                         to authenticated;
grant execute on function public.trajeto(uuid, timestamptz)       to authenticated;

-- A tablet-api e a loc-usuarios usam a chave secreta (service_role)
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Realtime do painel também para perfis (não) e auditoria (não): só tablets, comandos e fotos (já configurado no 001)
