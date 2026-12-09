-- ============================================================================
-- BoatBook · Cadastro de usuários
--
-- Cria o perfil em public.usuarios assim que a conta nasce em auth.users
-- (supabase.auth.signUp), sem depender do primeiro login. Assim o e-mail e o
-- nome do cadastro já ficam registrados na tabela, mesmo que a confirmação de
-- e-mail esteja ativada.
--
-- Este arquivo é idempotente: pode ser reexecutado.
-- ============================================================================

create or replace function public.criar_perfil_usuario_auth()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_nome  text;
begin
  if v_email = '' then
    return new;
  end if;

  v_nome := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
    nullif(initcap(replace(split_part(v_email, '@', 1), '.', ' ')), ''),
    'Cliente'
  );

  insert into public.usuarios (auth_user_id, nome, email)
  values (new.id, v_nome, v_email)
  on conflict ((lower(email))) do update
     set auth_user_id = excluded.auth_user_id
   where public.usuarios.auth_user_id is null
      or not exists (
        select 1 from auth.users a where a.id = public.usuarios.auth_user_id
      );

  return new;
end;
$$;

comment on function public.criar_perfil_usuario_auth() is
  'Cria/liga o perfil em public.usuarios quando uma conta nasce no Supabase Auth.';

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.criar_perfil_usuario_auth();

-- ----------------------------------------------------------------------------
-- Confirmação automática de e-mail
-- ----------------------------------------------------------------------------
-- O projeto não usa verificação por e-mail. Sem isso, o cadastro ficaria
-- pendente até clicar no link do e-mail e o app não conseguiria entrar.
create or replace function public.confirmar_email_usuario_auth()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update auth.users
     set email_confirmed_at = coalesce(email_confirmed_at, now())
   where id = new.id
     and email_confirmed_at is null;

  return new;
end;
$$;

comment on function public.confirmar_email_usuario_auth() is
  'Confirma o e-mail automaticamente (projeto sem verificação por e-mail).';

drop trigger if exists on_auth_user_auto_confirm on auth.users;
create trigger on_auth_user_auto_confirm
after insert on auth.users
for each row execute function public.confirmar_email_usuario_auth();

-- Confirma contas antigas que ficaram pendentes antes do trigger.
update auth.users
   set email_confirmed_at = now()
 where email_confirmed_at is null
   and deleted_at is null;

-- ----------------------------------------------------------------------------
-- Ajustes para contas que já existiam antes do trigger
-- ----------------------------------------------------------------------------

-- Liga pelo e-mail os perfis ainda sem vínculo (ex.: usuários do seed).
update public.usuarios u
   set auth_user_id = a.id
  from auth.users a
 where u.auth_user_id is null
   and lower(a.email) = lower(u.email);

-- Limpa vínculos órfãos (conta removida do Auth) para permitir relink.
update public.usuarios u
   set auth_user_id = null
 where u.auth_user_id is not null
   and not exists (select 1 from auth.users a where a.id = u.auth_user_id);
