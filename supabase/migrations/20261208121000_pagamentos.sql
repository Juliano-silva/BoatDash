-- ============================================================================
-- BoatBook · 0002 · Pagamentos, preços e funções da aplicação
-- Execute depois de 20261208120000_init.sql e antes do seed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Preço da viagem
-- ----------------------------------------------------------------------------
alter table public.barcos
  add column if not exists preco_centavos integer not null default 0;

do $$ begin
  alter table public.barcos
    add constraint barcos_preco_centavos_check check (preco_centavos >= 0);
exception when duplicate_object then null; end $$;

comment on column public.barcos.preco_centavos is 'Preço do assento em centavos.';

update public.barcos set preco_centavos = 18990 where codigo = 'b1' and preco_centavos = 0;
update public.barcos set preco_centavos = 24900 where codigo = 'b2' and preco_centavos = 0;
update public.barcos set preco_centavos = 34990 where codigo = 'b3' and preco_centavos = 0;

-- ----------------------------------------------------------------------------
-- Pagamentos
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.pagamento_metodo as enum ('pix', 'cartao_credito', 'cartao_debito', 'boleto');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.pagamento_status as enum ('pendente', 'aprovado', 'recusado', 'reembolsado');
exception when duplicate_object then null; end $$;

create table if not exists public.pagamentos (
  id               uuid primary key default gen_random_uuid(),
  reserva_id       uuid not null unique references public.reservas (id) on delete cascade,
  usuario_id       uuid not null references public.usuarios (id) on delete cascade,
  metodo           public.pagamento_metodo not null,
  status           public.pagamento_status not null default 'pendente',
  valor_centavos   integer not null check (valor_centavos >= 0),
  codigo_transacao text,
  pago_em          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

comment on table public.pagamentos is 'Pagamento (simulado) vinculado a uma reserva.';

create index if not exists pagamentos_usuario_id_idx
  on public.pagamentos (usuario_id, created_at desc);

drop trigger if exists trg_pagamentos_updated_at on public.pagamentos;
create trigger trg_pagamentos_updated_at
before update on public.pagamentos
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Perfil do usuário autenticado (vincula auth.users → public.usuarios)
-- ----------------------------------------------------------------------------
create or replace function public.garantir_perfil()
returns public.usuarios
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email   text := lower(coalesce(auth.email(), ''));
  v_usuario public.usuarios;
begin
  if auth.uid() is null or v_email = '' then
    raise exception 'Sessão inválida.' using errcode = '28000';
  end if;

  select * into v_usuario
    from public.usuarios u
   where u.auth_user_id = auth.uid();
  if found then
    return v_usuario;
  end if;

  update public.usuarios u
     set auth_user_id = auth.uid()
   where lower(u.email) = v_email
     and u.auth_user_id is null
  returning * into v_usuario;
  if found then
    return v_usuario;
  end if;

  insert into public.usuarios (auth_user_id, nome, email)
  values (
    auth.uid(),
    coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'nome', ''), split_part(v_email, '@', 1)),
    v_email
  )
  returning * into v_usuario;

  return v_usuario;
exception
  when unique_violation then
    select * into v_usuario
      from public.usuarios u
     where u.auth_user_id = auth.uid() or lower(u.email) = v_email
     limit 1;

    if v_usuario.id is null then
      raise;
    end if;

    if v_usuario.auth_user_id is null then
      update public.usuarios
         set auth_user_id = auth.uid()
       where id = v_usuario.id
      returning * into v_usuario;
    end if;

    return v_usuario;
end;
$$;

comment on function public.garantir_perfil() is 'Garante o perfil em public.usuarios para o usuário autenticado.';

-- ----------------------------------------------------------------------------
-- Data de "hoje" no fuso do Brasil
-- ----------------------------------------------------------------------------
-- O banco roda em UTC; usar current_date faria a viagem de hoje falhar entre
-- 21h e 0h (horário de Brasília). As viagens usam o fuso America/Sao_Paulo.
create or replace function public.hoje_viagem()
returns date
language sql
stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

comment on function public.hoje_viagem() is 'Data atual em America/Sao_Paulo (fuso das viagens).';

alter table public.reservas
  alter column data_viagem set default public.hoje_viagem();

-- ----------------------------------------------------------------------------
-- Reserva + pagamento em uma única transação (chamada pelo app)
-- ----------------------------------------------------------------------------
create or replace function public.reservar_e_pagar(
  p_barco_id    uuid,
  p_data_viagem date,
  p_assento     text,
  p_metodo      public.pagamento_metodo
)
returns public.reservas
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_usuario_id uuid := public.usuario_atual_id();
  v_barco      public.barcos;
  v_reserva    public.reservas;
begin
  if v_usuario_id is null then
    raise exception 'Faça login para reservar.' using errcode = '28000';
  end if;

  if p_metodo is null then
    raise exception 'Escolha um método de pagamento.';
  end if;

  if p_data_viagem is null or p_data_viagem < public.hoje_viagem() then
    raise exception 'Data de viagem inválida.';
  end if;

  select * into v_barco
    from public.barcos b
   where b.id = p_barco_id
     and b.ativo;
  if not found then
    raise exception 'Barco indisponível para reserva.';
  end if;

  begin
    insert into public.reservas (usuario_id, barco_id, data_viagem, assento, status, valor_centavos)
    values (
      v_usuario_id,
      p_barco_id,
      p_data_viagem,
      upper(trim(p_assento)),
      'pendente',
      v_barco.preco_centavos
    )
    returning * into v_reserva;
  exception
    when unique_violation then
      raise exception 'Este assento acabou de ser reservado. Escolha outro.'
        using errcode = 'P0001';
  end;

  insert into public.pagamentos (
    reserva_id, usuario_id, metodo, status, valor_centavos, codigo_transacao, pago_em
  ) values (
    v_reserva.id,
    v_usuario_id,
    p_metodo,
    'aprovado',
    v_reserva.valor_centavos,
    'SIM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    now()
  );

  update public.reservas
     set status = 'confirmada'
   where id = v_reserva.id
  returning * into v_reserva;

  return v_reserva;
end;
$$;

comment on function public.reservar_e_pagar(uuid, date, text, public.pagamento_metodo)
  is 'Cria a reserva, registra o pagamento simulado e confirma a reserva.';

revoke all on function public.garantir_perfil() from public;
grant execute on function public.garantir_perfil() to authenticated, service_role;

revoke all on function public.reservar_e_pagar(uuid, date, text, public.pagamento_metodo) from public;
grant execute on function public.reservar_e_pagar(uuid, date, text, public.pagamento_metodo) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- RLS dos pagamentos
-- ----------------------------------------------------------------------------
alter table public.pagamentos enable row level security;

drop policy if exists "pagamentos_ler_proprios_ou_admin" on public.pagamentos;
create policy "pagamentos_ler_proprios_ou_admin"
  on public.pagamentos for select
  using (usuario_id = public.usuario_atual_id() or public.is_admin());

grant select on public.pagamentos to authenticated;
grant all on public.pagamentos to service_role;

-- ----------------------------------------------------------------------------
-- View de reservas com dados do pagamento (colunas acrescentadas ao final)
-- ----------------------------------------------------------------------------
create or replace view public.vw_reservas_detalhadas
with (security_invoker = true) as
select r.id,
       r.data_viagem,
       r.assento,
       r.status,
       r.valor_centavos,
       r.created_at,
       u.id    as usuario_id,
       u.nome  as usuario_nome,
       u.email as usuario_email,
       b.id    as barco_id,
       b.nome  as barco_nome,
       b.origem,
       b.destino,
       b.partida,
       e.id    as empresa_id,
       e.nome  as empresa_nome,
       p.metodo as pagamento_metodo,
       p.status as pagamento_status
  from public.reservas r
  join public.usuarios u on u.id = r.usuario_id
  join public.barcos b   on b.id = r.barco_id
  join public.empresas e on e.id = b.empresa_id
  left join public.pagamentos p on p.reserva_id = r.id;

comment on view public.vw_reservas_detalhadas is 'Reservas com dados de usuário, barco, empresa e pagamento.';

-- ----------------------------------------------------------------------------
-- Receita por empresa (acrescenta a coluna no final da view existente)
-- ----------------------------------------------------------------------------
create or replace view public.vw_vendas_por_empresa
with (security_invoker = false) as
select e.id   as empresa_id,
       e.nome as empresa_nome,
       count(r.id) filter (where r.status in ('confirmada', 'concluida'))::integer as total_reservas,
       coalesce(sum(r.valor_centavos) filter (where r.status in ('confirmada', 'concluida')), 0)::integer as receita_centavos
  from public.empresas e
  left join public.barcos b   on b.empresa_id = e.id
  left join public.reservas r on r.barco_id = b.id
 group by e.id, e.nome;

comment on view public.vw_vendas_por_empresa is 'Reservas confirmadas/concluídas e receita por empresa.';
