-- =====================================================================
-- Localiza ACS | 004 — Pontos guardados sem internet e eventos do tablet
-- Rodar depois do 20261206020000_seguranca_painel.sql
--
--  * localizacoes.sem_internet: o ponto foi capturado sem conexão e enviado depois
--  * eventos_tablet: localização desligada/religada, internet caiu/voltou,
--    app reiniciado, permissão removida (só no expediente)
--  * tablets.protegido: o app está instalado como dono do aparelho (localização travada)
-- =====================================================================

alter table public.localizacoes add column if not exists sem_internet boolean not null default false;
alter table public.tablets      add column if not exists protegido    boolean;

create table if not exists public.eventos_tablet (
  id           bigint generated always as identity primary key,
  tablet_id    uuid not null references public.tablets(id) on delete cascade,
  tipo         text not null check (tipo in ('gps_desligado', 'gps_ligado', 'sem_internet', 'internet_voltou',
                                             'permissao_removida', 'app_iniciado')),
  detalhe      text,
  quando       timestamptz not null,
  recebido_em  timestamptz not null default now()
);
create index if not exists eventos_tablet_idx on public.eventos_tablet (tablet_id, quando desc);

alter table public.eventos_tablet enable row level security;
drop policy if exists eventos_ler on public.eventos_tablet;
create policy eventos_ler on public.eventos_tablet for select to authenticated using (usuario_ativo());

revoke all on public.eventos_tablet from anon, authenticated;
grant select on public.eventos_tablet to authenticated;
grant all on public.eventos_tablet to service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'eventos_tablet') then
    alter publication supabase_realtime add table public.eventos_tablet;
  end if;
end $$;

-- O trajeto passa a dizer quais pontos foram guardados sem internet
drop function if exists public.trajeto(uuid, timestamptz);
create or replace function public.trajeto(p_tablet uuid, p_desde timestamptz)
returns table (lat double precision, lng double precision, precisao real, capturado_em timestamptz, sem_internet boolean)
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
    select l.lat, l.lng, l.precisao, l.capturado_em, l.sem_internet
    from localizacoes l
    where l.tablet_id = p_tablet
      and l.capturado_em >= greatest(p_desde, now() - interval '24 hours')
    order by l.capturado_em
    limit 5000;
end $$;
revoke execute on function public.trajeto(uuid, timestamptz) from public, anon;
grant execute on function public.trajeto(uuid, timestamptz) to authenticated;

-- o campo "protegido" é do tablet, não entra na auditoria de alterações do painel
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
      'gps_ativo','pontos_na_fila','versao_app','modelo','token_hash','codigo_cadastro','codigo_expira_em','cadastrado_em',
      'protegido']);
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
