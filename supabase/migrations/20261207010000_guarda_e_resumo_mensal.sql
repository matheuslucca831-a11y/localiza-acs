-- =====================================================================
-- Guarda dos dados (LGPD) e resumo mensal por ACS
--
-- Prazos (definidos em 07/12/2026):
--   posições (trajeto) ........ 90 dias
--   fotos ..................... 90 dias (apagadas do Storage pela Edge Function tablet-api)
--   ocorrências e pedidos ..... 1 ano
--   resumo mensal ............. sem prazo (só totais, sem trajeto)
--   auditoria ................. sem prazo (não pode ser apagada)
--
-- Antes de as posições de um mês serem apagadas, o resumo do mês é gerado e guardado.
-- A limpeza roda todo dia às 00:15 (horário de Brasília) pelo pg_cron.
-- =====================================================================

-- ---------------------------------------------------------------- resumo mensal
create table if not exists public.resumo_mensal (
  tablet_id             uuid not null references public.tablets(id) on delete cascade,
  mes                   date not null check (extract(day from mes) = 1),
  nome_acs              text not null,          -- como estava no fim do mês
  unidade               text,
  dias_com_registro     int  not null default 0,
  pontos                int  not null default 0,
  horas_com_localizacao numeric(7,2) not null default 0,
  horas_fora_da_unidade numeric(7,2),            -- null se a unidade não tem posição
  km_percorridos        numeric(8,2) not null default 0,
  horas_sem_internet    numeric(7,2) not null default 0,
  vezes_gps_desligado   int  not null default 0,
  gerado_em             timestamptz not null default now(),
  primary key (tablet_id, mes)
);
comment on table public.resumo_mensal is 'Totais por ACS e mês. Fica guardado depois que as posições são apagadas (90 dias).';

alter table public.resumo_mensal enable row level security;
drop policy if exists resumo_ler on public.resumo_mensal;
create policy resumo_ler on public.resumo_mensal for select to authenticated using (usuario_ativo());
revoke all on public.resumo_mensal from anon, authenticated;
grant select on public.resumo_mensal to authenticated;
grant all on public.resumo_mensal to service_role;

-- ---------------------------------------------------------------- cálculo
-- Regras:
--  * só conta o intervalo entre dois pontos seguidos se for de até 5 min (mais que isso = tablet parado/sem sinal);
--  * km: usa 1 ponto a cada 2 min (o GPS "tremendo" parado não soma), ignora pontos com margem de erro
--    acima de 50 m, deslocamentos menores que 20 m ou que a margem de erro e velocidades acima de 120 km/h;
--  * fora da unidade: ponto a mais de 200 m da unidade do tablet.
create or replace function public.calcular_resumo_mensal(p_mes date)
returns table (
  tablet_id uuid, nome_acs text, unidade text, dias_com_registro int, pontos int,
  horas_com_localizacao numeric, horas_fora_da_unidade numeric, km_percorridos numeric,
  horas_sem_internet numeric, vezes_gps_desligado int
)
language sql stable security definer set search_path = '' as $$
  with cfg as (
    select coalesce((select fuso from public.config where id = 1), 'America/Sao_Paulo') as fuso
  ), periodo as (
    select (date_trunc('month', p_mes)::timestamp at time zone cfg.fuso) as ini,
           ((date_trunc('month', p_mes) + interval '1 month')::timestamp at time zone cfg.fuso) as fim,
           cfg.fuso
      from cfg
  ), p as (
    select l.tablet_id, l.lat, l.lng, l.precisao, l.capturado_em, l.sem_internet,
           lag(l.lat)          over w as lat0,
           lag(l.lng)          over w as lng0,
           lag(l.precisao)     over w as prec0,
           lag(l.capturado_em) over w as t0
      from public.localizacoes l, periodo
     where l.capturado_em >= periodo.ini and l.capturado_em < periodo.fim
    window w as (partition by l.tablet_id order by l.capturado_em)
  ), seg as (
    select p.*,
           extract(epoch from p.capturado_em - p.t0) as dt,
           2 * 6371000 * asin(sqrt(
             power(sin(radians(p.lat - p.lat0) / 2), 2) +
             cos(radians(p.lat0)) * cos(radians(p.lat)) * power(sin(radians(p.lng - p.lng0) / 2), 2)
           )) as dist,
           case when u.lat is not null and u.lng is not null then
             2 * 6371000 * asin(sqrt(
               power(sin(radians(p.lat - u.lat) / 2), 2) +
               cos(radians(u.lat)) * cos(radians(p.lat)) * power(sin(radians(p.lng - u.lng) / 2), 2)
             )) end as dist_unidade
      from p
      join public.tablets t on t.id = p.tablet_id
      left join public.unidades u on u.id = t.unidade_id
  ), tot as (
    select s.tablet_id,
           count(distinct (s.capturado_em at time zone (select fuso from periodo))::date)::int as dias,
           count(*)::int as pontos,
           sum(case when s.dt > 0 and s.dt <= 300 then s.dt else 0 end) / 3600.0 as h_loc,
           case when bool_or(s.dist_unidade is not null) then
             sum(case when s.dt > 0 and s.dt <= 300 and s.dist_unidade > 200 then s.dt else 0 end) / 3600.0 end as h_fora,
           sum(case when s.dt > 0 and s.dt <= 300 and s.sem_internet then s.dt else 0 end) / 3600.0 as h_off
      from seg s
     group by s.tablet_id
  ), amostra as (
    -- 1 ponto bom a cada 2 minutos, para medir distância sem somar o "tremor" do GPS
    select distinct on (l.tablet_id, floor(extract(epoch from l.capturado_em) / 120))
           l.tablet_id, l.lat, l.lng, l.precisao, l.capturado_em
      from public.localizacoes l, periodo
     where l.capturado_em >= periodo.ini and l.capturado_em < periodo.fim
       and coalesce(l.precisao, 0) <= 50
     order by l.tablet_id, floor(extract(epoch from l.capturado_em) / 120), l.capturado_em
  ), trechos as (
    select a.tablet_id, a.precisao,
           lag(a.precisao) over w as prec0,
           extract(epoch from a.capturado_em - lag(a.capturado_em) over w) as dt,
           2 * 6371000 * asin(sqrt(
             power(sin(radians(a.lat - lag(a.lat) over w) / 2), 2) +
             cos(radians(lag(a.lat) over w)) * cos(radians(a.lat)) * power(sin(radians(a.lng - lag(a.lng) over w) / 2), 2)
           )) as dist
      from amostra a
    window w as (partition by a.tablet_id order by a.capturado_em)
  ), km as (
    select tr.tablet_id,
           sum(case when tr.dt > 0 and tr.dt <= 600
                     and tr.dist > greatest(coalesce(tr.precisao, 0), coalesce(tr.prec0, 0), 20)
                     and tr.dist / tr.dt <= 120 / 3.6
                    then tr.dist else 0 end) / 1000.0 as km
      from trechos tr
     group by tr.tablet_id
  ), gps as (
    select e.tablet_id, count(*)::int as n
      from public.eventos_tablet e, periodo
     where e.tipo = 'gps_desligado' and e.quando >= periodo.ini and e.quando < periodo.fim
     group by e.tablet_id
  )
  select t.id, t.nome_acs, t.unidade,
         coalesce(tot.dias, 0), coalesce(tot.pontos, 0),
         round(coalesce(tot.h_loc, 0)::numeric, 2),
         round(tot.h_fora::numeric, 2),
         round(coalesce(km.km, 0)::numeric, 2),
         round(coalesce(tot.h_off, 0)::numeric, 2),
         coalesce(gps.n, 0)
    from public.tablets t
    left join tot on tot.tablet_id = t.id
    left join km  on km.tablet_id = t.id
    left join gps on gps.tablet_id = t.id
   where tot.tablet_id is not null or gps.tablet_id is not null;
$$;
revoke execute on function public.calcular_resumo_mensal(date) from public, anon, authenticated;

-- Guarda o resumo de um mês já encerrado (refaz se pedir de novo).
create or replace function public.gerar_resumo_mensal(p_mes date)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into public.resumo_mensal as r (tablet_id, mes, nome_acs, unidade, dias_com_registro, pontos,
    horas_com_localizacao, horas_fora_da_unidade, km_percorridos, horas_sem_internet, vezes_gps_desligado, gerado_em)
  select c.tablet_id, date_trunc('month', p_mes)::date, c.nome_acs, c.unidade, c.dias_com_registro, c.pontos,
         c.horas_com_localizacao, c.horas_fora_da_unidade, c.km_percorridos, c.horas_sem_internet, c.vezes_gps_desligado, now()
    from public.calcular_resumo_mensal(p_mes) c
  on conflict (tablet_id, mes) do update set
    nome_acs = excluded.nome_acs, unidade = excluded.unidade, dias_com_registro = excluded.dias_com_registro,
    pontos = excluded.pontos, horas_com_localizacao = excluded.horas_com_localizacao,
    horas_fora_da_unidade = excluded.horas_fora_da_unidade, km_percorridos = excluded.km_percorridos,
    horas_sem_internet = excluded.horas_sem_internet, vezes_gps_desligado = excluded.vezes_gps_desligado,
    gerado_em = now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.gerar_resumo_mensal(date) from public, anon, authenticated;

-- índice leve por data (BRIN): deixa a limpeza e o resumo rápidos sem ocupar quase nada
create index if not exists localizacoes_tempo_brin on public.localizacoes using brin (capturado_em);

-- ---------------------------------------------------------------- limpeza diária
drop function if exists public.limpar_localizacoes_antigas();

create or replace function public.limpar_dados_antigos()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_fuso   text := coalesce((select fuso from public.config where id = 1), 'America/Sao_Paulo');
  v_mes    date;
  v_atual  date := date_trunc('month', now() at time zone v_fuso)::date;
  v_resumos int := 0;
  v_pos    int; v_ev int; v_cmd int;
begin
  -- 1. resumo de todo mês já encerrado que ainda tem posições e ainda não foi resumido
  for v_mes in
    select distinct date_trunc('month', l.capturado_em at time zone v_fuso)::date
      from public.localizacoes l
     where l.capturado_em < (v_atual::timestamp at time zone v_fuso)
  loop
    if not exists (select 1 from public.resumo_mensal r where r.mes = v_mes) then
      v_resumos := v_resumos + public.gerar_resumo_mensal(v_mes);
    end if;
  end loop;

  -- 2. apaga o que passou do prazo
  delete from public.localizacoes where capturado_em < now() - interval '90 days';
  get diagnostics v_pos = row_count;
  delete from public.eventos_tablet where quando < now() - interval '1 year';
  get diagnostics v_ev = row_count;
  delete from public.comandos where criado_em < now() - interval '1 year'
     and status not in ('pendente', 'entregue');
  get diagnostics v_cmd = row_count;

  return jsonb_build_object('resumos_gerados', v_resumos, 'posicoes_apagadas', v_pos,
                            'ocorrencias_apagadas', v_ev, 'pedidos_apagados', v_cmd, 'em', now());
end $$;
revoke execute on function public.limpar_dados_antigos() from public, anon, authenticated;

-- ---------------------------------------------------------------- consulta pelo painel
-- Mês encerrado: devolve o resumo guardado. Mês atual (ou ainda sem resumo): calcula na hora.
create or replace function public.resumo_mensal(p_mes date)
returns table (
  tablet_id uuid, nome_acs text, unidade text, dias_com_registro int, pontos int,
  horas_com_localizacao numeric, horas_fora_da_unidade numeric, km_percorridos numeric,
  horas_sem_internet numeric, vezes_gps_desligado int, parcial boolean
)
language plpgsql security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', p_mes)::date;
begin
  if not public.usuario_ativo() then
    raise exception 'Acesso não liberado' using errcode = '42501';
  end if;
  perform public.registrar_auditoria('Consultou resumo mensal', 'relatorio', to_char(v_mes, 'YYYY-MM'),
    to_char(v_mes, 'MM/YYYY'), null);

  if exists (select 1 from public.resumo_mensal r where r.mes = v_mes) then
    return query
      select r.tablet_id, r.nome_acs, r.unidade, r.dias_com_registro, r.pontos, r.horas_com_localizacao,
             r.horas_fora_da_unidade, r.km_percorridos, r.horas_sem_internet, r.vezes_gps_desligado, false
        from public.resumo_mensal r where r.mes = v_mes
       order by r.nome_acs;
  else
    return query
      select c.*, true from public.calcular_resumo_mensal(v_mes) c order by c.nome_acs;
  end if;
end $$;
revoke execute on function public.resumo_mensal(date) from public, anon;
grant execute on function public.resumo_mensal(date) to authenticated;

-- ---------------------------------------------------------------- agendamento
-- pg_cron (Supabase: já vem disponível). 03:15 UTC = 00:15 em Brasília.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: ative o Cron no Supabase (Integrations > Cron) e rode este bloco de novo.';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('localiza-limpeza-diaria', '15 3 * * *', 'select public.limpar_dados_antigos()');
  exception when others then
    raise notice 'Não foi possível agendar a limpeza (%). Ative o Cron no Supabase (Integrations > Cron) e rode este bloco de novo.', sqlerrm;
  end;
end $$;
