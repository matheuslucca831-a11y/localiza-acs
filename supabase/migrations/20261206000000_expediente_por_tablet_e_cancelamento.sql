-- =====================================================================
-- Localiza ACS — v0.2
--  1) Expediente por funcionário (tablet). Campos vazios = usa o padrão.
--  2) Status "cancelado" para pedidos que o controlador cancela no painel.
-- =====================================================================

-- 1) Expediente próprio de cada tablet --------------------------------
alter table public.tablets
  add column if not exists exp_inicio time,
  add column if not exists exp_fim    time,
  add column if not exists exp_dias   smallint[];

alter table public.tablets drop constraint if exists tablets_expediente_check;
alter table public.tablets add constraint tablets_expediente_check check (
  (exp_inicio is null and exp_fim is null and exp_dias is null)
  or (exp_inicio is not null and exp_fim is not null and exp_dias is not null
      and exp_fim > exp_inicio and cardinality(exp_dias) > 0)
);

comment on column public.tablets.exp_inicio is 'Início do expediente deste funcionário (null = usa o padrão em config)';
comment on column public.tablets.exp_dias   is '1=segunda ... 7=domingo (null = usa o padrão em config)';

-- 2) Cancelamento de pedidos pelo painel -------------------------------
alter table public.comandos drop constraint if exists comandos_status_check;
alter table public.comandos add constraint comandos_status_check
  check (status in ('pendente', 'entregue', 'concluido', 'recusado', 'expirado', 'cancelado'));

drop policy if exists "painel cancela comandos" on public.comandos;
create policy "painel cancela comandos" on public.comandos
  for update to authenticated
  using (status in ('pendente', 'entregue'))
  with check (status = 'cancelado');
