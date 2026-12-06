-- =====================================================================
-- Localiza ACS | primeiro acesso (administrador)
-- Rode UMA VEZ, depois do 20261206020000_seguranca_painel.sql.
-- Os outros acessos você cria pelo próprio painel: Administração > Usuários.
--
-- O login precisa existir em Authentication > Users (o seu já existe).
-- No primeiro acesso o painel pede para cadastrar a verificação em duas etapas:
-- tenha no celular um app autenticador (Google Authenticator, Microsoft Authenticator...).
-- =====================================================================

do $$
declare
  -- >>>>>>>>>>>>>>>>>>>> TROQUE AQUI <<<<<<<<<<<<<<<<<<<<
  v_email text := 'matheus@gmail.com';
  v_nome  text := 'Matheus Lucca';
  -- >>>>>>>>>>>>>>>>>>>>>>>>>>>><<<<<<<<<<<<<<<<<<<<<<<<<<
  v_id uuid;
begin
  if to_regclass('public.perfis') is null then
    raise exception 'Rode antes o 20261206020000_seguranca_painel.sql.';
  end if;
  select id into v_id from auth.users where lower(email) = lower(v_email);
  if v_id is null then
    raise exception 'Não achei o login %. Crie em Authentication > Users > Add user.', v_email;
  end if;

  insert into public.perfis (id, nome, email, papel, deve_trocar_senha, ativo)
  values (v_id, v_nome, lower(v_email), 'administrador', false, true)
  on conflict (id) do update set nome = excluded.nome, papel = 'administrador', ativo = true;

  raise notice 'Pronto! Entre no painel com % e a sua senha.', v_email;
end $$;
