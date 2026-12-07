-- =====================================================================
-- Cadastro do tablet protegido contra tentativas de adivinhar o código
--
--  * código de 8 caracteres (≈ 1 trilhão de combinações), válido por no máximo 24 h, uso único;
--  * cada endereço de internet (IP) pode errar o código 5 vezes em 15 min; depois disso fica bloqueado;
--  * se houver muitos erros no total (ataque de vários IPs), o cadastro pausa por 15 min para todos;
--  * muitos erros geram um aviso na auditoria;
--  * o cadastro é feito por uma função do banco (sem custo por chamada); a Edge Function usa a mesma regra.
-- Os IPs são guardados só como "hash" (não dá para saber o endereço) e apagados depois de 1 dia.
-- =====================================================================

-- ---------------------------------------------------------------- dados internos
create table if not exists public.config_interna (
  chave text primary key,
  valor text not null
);
alter table public.config_interna enable row level security;
revoke all on public.config_interna from anon, authenticated;
insert into public.config_interna (chave, valor)
values ('sal_ip', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (chave) do nothing;

create table if not exists public.tentativas_cadastro (
  id       bigint generated always as identity primary key,
  ip_hash  text not null,
  quando   timestamptz not null default now()
);
create index if not exists tentativas_cadastro_ip_idx on public.tentativas_cadastro (ip_hash, quando desc);
create index if not exists tentativas_cadastro_quando_idx on public.tentativas_cadastro (quando desc);
alter table public.tentativas_cadastro enable row level security;
revoke all on public.tentativas_cadastro from anon, authenticated;

-- ---------------------------------------------------------------- código: 8 caracteres e no máximo 24 h
create or replace function public.tg_tablets_codigo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.codigo_cadastro is not null
     and (tg_op = 'INSERT' or new.codigo_cadastro is distinct from old.codigo_cadastro
          or new.codigo_expira_em is distinct from old.codigo_expira_em) then
    new.codigo_cadastro := upper(regexp_replace(new.codigo_cadastro, '[^A-Za-z0-9]', '', 'g'));
    if new.codigo_cadastro !~ '^[A-Z0-9]{8}$' then
      raise exception 'O código de cadastro precisa ter 8 letras/números.';
    end if;
    new.codigo_expira_em := least(coalesce(new.codigo_expira_em, now() + interval '24 hours'), now() + interval '24 hours');
  end if;
  return new;
end $$;
drop trigger if exists tablets_codigo on public.tablets;
create trigger tablets_codigo before insert or update of codigo_cadastro, codigo_expira_em on public.tablets
  for each row execute function public.tg_tablets_codigo();

-- ---------------------------------------------------------------- cadastro (regra única)
create or replace function public.registrar_tablet_interno(p_codigo text, p_versao text, p_modelo text, p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_max_por_ip   constant int := 5;      -- erros por IP em 15 min
  c_max_geral    constant int := 300;    -- erros no total em 15 min (pausa geral)
  c_aviso        constant int := 30;     -- erros no total em 15 min que geram aviso na auditoria
  v_ip_hash text;
  v_codigo  text;
  v_id      uuid;
  v_nome    text;
  v_unidade text;
  v_ini     time;
  v_fim     time;
  v_dias    smallint[];
  v_token   text;
  v_erros   int;
  v_cfg     jsonb;
begin
  v_ip_hash := encode(sha256(convert_to(coalesce(nullif(trim(p_ip), ''), 'desconhecido')
               || (select valor from public.config_interna where chave = 'sal_ip'), 'UTF8')), 'hex');

  if (select count(*) from public.tentativas_cadastro
       where ip_hash = v_ip_hash and quando > now() - interval '15 minutes') >= c_max_por_ip then
    return jsonb_build_object('erro', 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.', 'motivo', 'bloqueado');
  end if;
  if (select count(*) from public.tentativas_cadastro where quando > now() - interval '15 minutes') >= c_max_geral then
    return jsonb_build_object('erro', 'O cadastro está pausado por segurança. Tente de novo em alguns minutos.', 'motivo', 'pausado');
  end if;

  v_codigo := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_codigo ~ '^[A-Z0-9]{8}$' then
    select id, nome_acs, unidade, exp_inicio, exp_fim, exp_dias
      into v_id, v_nome, v_unidade, v_ini, v_fim, v_dias
      from public.tablets
     where codigo_cadastro = v_codigo and ativo
       and (codigo_expira_em is null or codigo_expira_em > now())
     for update;
  end if;

  if v_id is null then
    insert into public.tentativas_cadastro (ip_hash) values (v_ip_hash);
    select count(*) into v_erros from public.tentativas_cadastro where quando > now() - interval '15 minutes';
    if v_erros >= c_aviso and not exists (
      select 1 from public.auditoria where acao = 'Muitas tentativas de cadastro erradas' and criado_em > now() - interval '1 hour'
    ) then
      insert into public.auditoria (usuario_nome, acao, alvo_tipo, detalhe)
      values ('Sistema', 'Muitas tentativas de cadastro erradas', 'seguranca',
              jsonb_build_object('erros_em_15_min', v_erros));
    end if;
    return jsonb_build_object('erro', 'Código não encontrado, já usado ou vencido. Confira ou peça um novo no painel.', 'motivo', 'codigo');
  end if;

  -- token de 64 caracteres aleatórios; guardamos só o hash
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  update public.tablets set
    token_hash       = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    codigo_cadastro  = null,
    codigo_expira_em = null,
    cadastrado_em    = now(),
    ultimo_contato   = now(),
    versao_app       = left(nullif(p_versao, ''), 30),
    modelo           = left(nullif(p_modelo, ''), 80)
  where id = v_id;

  insert into public.auditoria (usuario_nome, acao, alvo_tipo, alvo_id, alvo_nome, detalhe)
  values ('Sistema', 'Tablet ativado no aparelho', 'tablet', v_id::text, v_nome,
          jsonb_build_object('modelo', left(nullif(p_modelo, ''), 80)));

  select jsonb_build_object(
           'hora_inicio', coalesce(v_ini, c.hora_inicio),
           'hora_fim',    coalesce(v_fim, c.hora_fim),
           'dias',        to_jsonb(case when v_ini is not null and v_fim is not null
                                         and coalesce(cardinality(v_dias), 0) > 0 then v_dias else c.dias end),
           'intervalo_seg', c.intervalo_seg,
           'fuso',        c.fuso)
    into v_cfg
    from public.config c where c.id = 1;

  return jsonb_build_object(
    'token', v_token,
    'tablet', jsonb_build_object('id', v_id, 'nome_acs', v_nome, 'unidade', v_unidade),
    'config', coalesce(v_cfg, jsonb_build_object('hora_inicio', '07:00:00', 'hora_fim', '17:00:00', 'dias', '[1,2,3,4,5]'::jsonb,
                                                 'intervalo_seg', 30, 'fuso', 'America/Sao_Paulo'))
  );
end $$;
revoke execute on function public.registrar_tablet_interno(text, text, text, text) from public, anon, authenticated;
grant execute on function public.registrar_tablet_interno(text, text, text, text) to service_role;

-- Chamada pelo app (chave pública). O IP vem do cabeçalho que o Supabase repassa.
create or replace function public.tablet_registrar(p_codigo text, p_versao text default null, p_modelo text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cab jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip  text  := coalesce(nullif(v_cab->>'cf-connecting-ip', ''), split_part(coalesce(v_cab->>'x-forwarded-for', ''), ',', 1));
begin
  return public.registrar_tablet_interno(p_codigo, p_versao, p_modelo, trim(v_ip));
end $$;
revoke execute on function public.tablet_registrar(text, text, text) from public, authenticated;
grant execute on function public.tablet_registrar(text, text, text) to anon, service_role;

-- ---------------------------------------------------------------- limpeza: tentativas antigas saem em 1 dia
create or replace function public.limpar_dados_antigos()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_fuso   text := coalesce((select fuso from public.config where id = 1), 'America/Sao_Paulo');
  v_mes    date;
  v_atual  date := date_trunc('month', now() at time zone v_fuso)::date;
  v_resumos int := 0;
  v_pos    int; v_ev int; v_cmd int; v_tent int;
begin
  for v_mes in
    select distinct date_trunc('month', l.capturado_em at time zone v_fuso)::date
      from public.localizacoes l
     where l.capturado_em < (v_atual::timestamp at time zone v_fuso)
  loop
    if not exists (select 1 from public.resumo_mensal r where r.mes = v_mes) then
      v_resumos := v_resumos + public.gerar_resumo_mensal(v_mes);
    end if;
  end loop;

  delete from public.localizacoes where capturado_em < now() - interval '90 days';
  get diagnostics v_pos = row_count;
  delete from public.eventos_tablet where quando < now() - interval '1 year';
  get diagnostics v_ev = row_count;
  delete from public.comandos where criado_em < now() - interval '1 year'
     and status not in ('pendente', 'entregue');
  get diagnostics v_cmd = row_count;
  delete from public.tentativas_cadastro where quando < now() - interval '1 day';
  get diagnostics v_tent = row_count;

  return jsonb_build_object('resumos_gerados', v_resumos, 'posicoes_apagadas', v_pos, 'ocorrencias_apagadas', v_ev,
                            'pedidos_apagados', v_cmd, 'tentativas_apagadas', v_tent, 'em', now());
end $$;
revoke execute on function public.limpar_dados_antigos() from public, anon, authenticated;
