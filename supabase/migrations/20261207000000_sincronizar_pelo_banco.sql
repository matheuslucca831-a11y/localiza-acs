-- =====================================================================
-- Envio do tablet direto pelo banco (sem Edge Function)
--
-- O tablet chama POST /rest/v1/rpc/tablet_sincronizar com a chave pública.
-- Faz exatamente o que a ação "sincronizar" da Edge Function tablet-api faz:
--   confere o token, aplica o expediente (pontos fora do horário são descartados),
--   grava pontos e ocorrências, atualiza o estado do tablet e entrega os pedidos.
-- Chamadas pelo banco não são cobradas por unidade no Supabase.
-- A Edge Function continua para cadastro, fotos e status de pedido (são poucas chamadas).
-- =====================================================================

create or replace function public.tablet_sincronizar(p_token text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tab        record;
  v_inicio     time;
  v_fim        time;
  v_dias       smallint[];
  v_intervalo  int;
  v_fuso       text;
  v_agora      timestamptz := now();
  v_futuro_ms  double precision := extract(epoch from now() + interval '5 minutes') * 1000;
  v_pontos     jsonb;
  v_eventos    jsonb;
  v_brutos     int;
  v_recebidos  int := 0;
  v_ult        record;
  v_dentro     boolean;
  v_comandos   jsonb;
begin
  -- 1. token
  if p_token is null or length(p_token) < 32 or length(p_token) > 200 then
    return jsonb_build_object('erro', 'nao_autorizado');
  end if;
  select id, ultima_posicao_em, exp_inicio, exp_fim, exp_dias
    into v_tab
    from public.tablets
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and ativo;
  if not found then
    return jsonb_build_object('erro', 'nao_autorizado');
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    p_dados := '{}'::jsonb;
  end if;

  -- 2. expediente (o do funcionário, se tiver; senão o padrão)
  select c.hora_inicio, c.hora_fim, c.dias, c.intervalo_seg, c.fuso
    into v_inicio, v_fim, v_dias, v_intervalo, v_fuso
    from public.config c where c.id = 1;
  if not found then
    v_inicio := '07:00'; v_fim := '17:00'; v_dias := '{1,2,3,4,5}'; v_intervalo := 30; v_fuso := 'America/Sao_Paulo';
  end if;
  if v_tab.exp_inicio is not null and v_tab.exp_fim is not null and coalesce(cardinality(v_tab.exp_dias), 0) > 0 then
    v_inicio := v_tab.exp_inicio; v_fim := v_tab.exp_fim; v_dias := v_tab.exp_dias;
  end if;

  -- 3. pontos (no máximo 500 por envio; só os válidos e do expediente)
  v_pontos := case when jsonb_typeof(p_dados->'pontos') = 'array' then p_dados->'pontos' else '[]'::jsonb end;
  v_brutos := least(jsonb_array_length(v_pontos), 500);

  with brutos as (
    select e
      from jsonb_array_elements(v_pontos) with ordinality as x(e, n)
     where n <= 500
  ), lidos as (
    select
      case when jsonb_typeof(e->'lat') = 'number' then (e->>'lat')::double precision end as lat,
      case when jsonb_typeof(e->'lng') = 'number' then (e->>'lng')::double precision end as lng,
      case when jsonb_typeof(e->'t')   = 'number' then (e->>'t')::double precision end   as t,
      case when jsonb_typeof(e->'acc') = 'number' and abs((e->>'acc')::numeric) < 1e6 then (e->>'acc')::real end as acc,
      case when jsonb_typeof(e->'alt') = 'number' and abs((e->>'alt')::numeric) < 1e6 then (e->>'alt')::real end as alt,
      case when jsonb_typeof(e->'vel') = 'number' and abs((e->>'vel')::numeric) < 1e6 then (e->>'vel')::real end as vel,
      case when jsonb_typeof(e->'dir') = 'number' and abs((e->>'dir')::numeric) < 1e6 then (e->>'dir')::real end as dir,
      coalesce(e->'off' = 'true'::jsonb, false) as off
    from brutos
  ), validos as (
    select *, to_timestamp(t / 1000) as quando
      from lidos
     where lat is not null and lng is not null and t is not null
       and abs(lat) <= 90 and abs(lng) <= 180 and not (lat = 0 and lng = 0)
       and t >= 946684800000 and t <= v_futuro_ms          -- de 2000 até daqui a 5 min
  ), do_expediente as (
    select * from validos
     where extract(isodow from quando at time zone v_fuso)::smallint = any(v_dias)
       and (quando at time zone v_fuso)::time >= v_inicio
       and (quando at time zone v_fuso)::time <  v_fim
  ), gravados as (
    insert into public.localizacoes (tablet_id, lat, lng, precisao, altitude, velocidade, direcao, capturado_em, sem_internet)
    select v_tab.id, lat, lng, acc, alt, vel, dir, quando, off from do_expediente
    returning lat, lng, precisao, capturado_em
  )
  select (select count(*) from gravados)::int as total, u.lat, u.lng, u.precisao, u.capturado_em
    into v_ult
    from (select 1) d
    left join lateral (select * from gravados order by capturado_em desc limit 1) u on true;
  v_recebidos := v_ult.total;

  -- 4. ocorrências (localização desligada, internet caiu...), só as do expediente
  v_eventos := case when jsonb_typeof(p_dados->'eventos') = 'array' then p_dados->'eventos' else '[]'::jsonb end;
  insert into public.eventos_tablet (tablet_id, tipo, detalhe, quando)
  select v_tab.id, tipo, detalhe, quando
    from (
      select e->>'tipo' as tipo,
             left(nullif(e->>'detalhe', ''), 200) as detalhe,
             to_timestamp((e->>'t')::double precision / 1000) as quando
        from jsonb_array_elements(v_eventos) with ordinality as x(e, n)
       where n <= 200
         and jsonb_typeof(e->'t') = 'number'
         and (e->>'t')::double precision between 946684800000 and v_futuro_ms
         and e->>'tipo' in ('gps_desligado', 'gps_ligado', 'sem_internet', 'internet_voltou', 'permissao_removida', 'app_iniciado')
    ) ev
   where extract(isodow from quando at time zone v_fuso)::smallint = any(v_dias)
     and (quando at time zone v_fuso)::time >= v_inicio
     and (quando at time zone v_fuso)::time <  v_fim;

  -- 5. estado do tablet
  update public.tablets t set
    ultimo_contato  = v_agora,
    bateria         = case when jsonb_typeof(p_dados->'bateria') = 'number' and (p_dados->>'bateria')::numeric between -1 and 100
                           then round((p_dados->>'bateria')::numeric)::smallint end,
    carregando      = case when jsonb_typeof(p_dados->'carregando') = 'boolean' then (p_dados->>'carregando')::boolean end,
    gps_ativo       = case when jsonb_typeof(p_dados->'gps_ativo') = 'boolean' then (p_dados->>'gps_ativo')::boolean end,
    pontos_na_fila  = case when jsonb_typeof(p_dados->'fila') = 'number' and (p_dados->>'fila')::numeric between 0 and 2000000000
                           then (p_dados->>'fila')::numeric::int end,
    protegido       = case when jsonb_typeof(p_dados->'protegido') = 'boolean' then (p_dados->>'protegido')::boolean end,
    versao_app      = coalesce(left(nullif(p_dados->>'versao', ''), 30), t.versao_app),
    ultima_lat      = case when v_ult.capturado_em is not null and (t.ultima_posicao_em is null or v_ult.capturado_em > t.ultima_posicao_em) then v_ult.lat else t.ultima_lat end,
    ultima_lng      = case when v_ult.capturado_em is not null and (t.ultima_posicao_em is null or v_ult.capturado_em > t.ultima_posicao_em) then v_ult.lng else t.ultima_lng end,
    ultima_precisao = case when v_ult.capturado_em is not null and (t.ultima_posicao_em is null or v_ult.capturado_em > t.ultima_posicao_em) then v_ult.precisao else t.ultima_precisao end,
    ultima_posicao_em = case when v_ult.capturado_em is not null and (t.ultima_posicao_em is null or v_ult.capturado_em > t.ultima_posicao_em) then v_ult.capturado_em else t.ultima_posicao_em end
  where t.id = v_tab.id;

  -- 6. pedidos vencidos
  update public.comandos set status = 'expirado'
   where tablet_id = v_tab.id and status in ('pendente', 'entregue') and expira_em < v_agora;

  -- 7. pedidos pendentes: foto só no expediente; alarme vale sempre (serve para achar tablet perdido)
  v_dentro := extract(isodow from v_agora at time zone v_fuso)::smallint = any(v_dias)
              and (v_agora at time zone v_fuso)::time >= v_inicio
              and (v_agora at time zone v_fuso)::time <  v_fim;

  if not v_dentro then
    update public.comandos
       set status = 'recusado', detalhe = 'Fora do expediente', concluido_em = v_agora
     where tablet_id = v_tab.id and status = 'pendente' and tipo = 'foto';
  end if;

  with entregues as (
    update public.comandos
       set status = 'entregue', entregue_em = v_agora
     where tablet_id = v_tab.id and status = 'pendente'
    returning id, tipo, criado_em
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo) order by criado_em), '[]'::jsonb)
    into v_comandos
    from entregues;

  return jsonb_build_object(
    'ok', true,
    'recebidos', v_recebidos,
    'descartados', v_brutos - v_recebidos,
    'comandos', v_comandos,
    'config', jsonb_build_object(
      'hora_inicio', v_inicio, 'hora_fim', v_fim, 'dias', to_jsonb(v_dias),
      'intervalo_seg', v_intervalo, 'fuso', v_fuso),
    'dentro_horario', v_dentro,
    'servidor_em', v_agora
  );
end $$;

-- Só a chave pública (papel anon) chama; sem o token de um tablet ativo, não faz nada.
revoke execute on function public.tablet_sincronizar(text, jsonb) from public, authenticated;
grant execute on function public.tablet_sincronizar(text, jsonb) to anon, service_role;

comment on function public.tablet_sincronizar(text, jsonb) is
  'Envio periódico do tablet (pontos, ocorrências, estado) e entrega de pedidos. Autenticado pelo token do tablet.';
