-- ============================================================================
-- BoatBook · 0001 · Schema inicial (Supabase / PostgreSQL 15+)
-- Entidades: empresas (apoio), usuarios, barcos, reservas, historico
-- Execute este arquivo uma única vez (SQL Editor do Supabase ou `supabase db push`).
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- Tipos (enums)
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.usuario_tipo as enum ('cliente', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.reserva_status as enum ('pendente', 'confirmada', 'cancelada', 'concluida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.historico_acao as enum ('criada', 'confirmada', 'cancelada', 'concluida', 'alterada', 'excluida');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- Funções utilitárias
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.set_updated_at() is 'Atualiza updated_at a cada UPDATE.';

-- ----------------------------------------------------------------------------
-- Empresas (tabela de apoio: dona dos barcos)
-- ----------------------------------------------------------------------------
create table if not exists public.empresas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null unique,
  created_at timestamptz not null default now()
);

comment on table public.empresas is 'Empresas de navegação responsáveis pelos barcos.';

-- ----------------------------------------------------------------------------
-- Usuários
-- ----------------------------------------------------------------------------
create table if not exists public.usuarios (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  nome         text not null,
  email        text not null,
  senha_hash   text,
  telefone     text,
  tipo         public.usuario_tipo not null default 'cliente',
  ativo        boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.usuarios is 'Clientes e administradores do BoatBook.';
comment on column public.usuarios.auth_user_id is 'Vínculo com auth.users (Supabase Auth). Nulo para contas criadas manualmente.';
comment on column public.usuarios.senha_hash is 'Hash bcrypt (pgcrypto). Nulo quando o login é feito pelo Supabase Auth.';

create unique index if not exists usuarios_email_key
  on public.usuarios (lower(email));

create index if not exists usuarios_auth_user_id_idx
  on public.usuarios (auth_user_id);

-- Se o usuário estiver logado via Supabase Auth, devolve o id em public.usuarios.
create or replace function public.usuario_atual_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id
    from public.usuarios u
   where u.auth_user_id = auth.uid()
     and u.ativo
   limit 1;
$$;

comment on function public.usuario_atual_id() is 'Id do usuário logado (mapeado de auth.uid()).';

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.usuarios u
     where u.auth_user_id = auth.uid()
       and u.tipo = 'admin'
       and u.ativo
  );
$$;

comment on function public.is_admin() is 'Indica se o usuário logado é administrador.';

-- ----------------------------------------------------------------------------
-- Barcos (cada registro representa uma viagem/embarcação do catálogo)
-- ----------------------------------------------------------------------------
create table if not exists public.barcos (
  id                  uuid primary key default gen_random_uuid(),
  codigo              text not null unique,
  empresa_id          uuid not null references public.empresas (id) on delete restrict,
  nome                text not null,
  origem              text not null,
  destino             text not null,
  partida             time not null,
  fileiras            integer not null check (fileiras between 1 and 50),
  assentos_por_fileira integer not null check (assentos_por_fileira between 1 and 10),
  capacidade          integer generated always as (fileiras * assentos_por_fileira) stored,
  ativo               boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.barcos is 'Catálogo de barcos/viagens disponíveis para reserva.';
comment on column public.barcos.codigo is 'Código curto usado pela aplicação (ex.: b1).';
comment on column public.barcos.capacidade is 'Total de assentos (fileiras × assentos por fileira).';

create index if not exists barcos_empresa_id_idx
  on public.barcos (empresa_id);

-- ----------------------------------------------------------------------------
-- Reservas
-- ----------------------------------------------------------------------------
create table if not exists public.reservas (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references public.usuarios (id) on delete cascade,
  barco_id       uuid not null references public.barcos (id) on delete restrict,
  data_viagem    date not null default (now() at time zone 'America/Sao_Paulo')::date,
  assento        text not null check (assento = upper(assento) and assento ~ '^[0-9]{1,2}[A-Z]$'),
  status         public.reserva_status not null default 'confirmada',
  valor_centavos integer check (valor_centavos is null or valor_centavos >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table public.reservas is 'Reserva de um assento em um barco para uma data de viagem.';
comment on column public.reservas.assento is 'Formato <fileira><letra>, por exemplo 3C.';

-- Um assento só pode estar ativo uma vez por barco/data.
-- Reservas canceladas liberam o assento.
create unique index if not exists reservas_assento_unico
  on public.reservas (barco_id, data_viagem, assento)
  where status in ('pendente', 'confirmada');

create index if not exists reservas_usuario_id_idx
  on public.reservas (usuario_id);

create index if not exists reservas_barco_data_idx
  on public.reservas (barco_id, data_viagem);

-- Valida o assento contra a configuração do barco (fileiras × assentos).
create or replace function public.validar_assento_reserva()
returns trigger
language plpgsql
as $$
declare
  v_fileiras integer;
  v_assentos integer;
  v_linha    integer;
  v_letra    integer;
begin
  new.assento := upper(trim(new.assento));

  select b.fileiras, b.assentos_por_fileira
    into v_fileiras, v_assentos
    from public.barcos b
   where b.id = new.barco_id;

  if not found then
    raise exception 'Barco % não encontrado.', new.barco_id
      using errcode = 'foreign_key_violation';
  end if;

  v_linha := (regexp_match(new.assento, '^[0-9]+'))[1]::integer;
  v_letra := ascii((regexp_match(new.assento, '[A-Z]$'))[1]) - ascii('A') + 1;

  if v_linha is null or v_linha < 1 or v_linha > v_fileiras then
    raise exception 'Fileira inválida (%): o barco % tem % fileiras.', new.assento, new.barco_id, v_fileiras
      using errcode = 'check_violation';
  end if;

  if v_letra is null or v_letra < 1 or v_letra > v_assentos then
    raise exception 'Assento inválido (%): o barco % tem % assentos por fileira.', new.assento, new.barco_id, v_assentos
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validar_assento on public.reservas;
create trigger trg_validar_assento
before insert or update of barco_id, assento on public.reservas
for each row execute function public.validar_assento_reserva();

-- ----------------------------------------------------------------------------
-- Histórico (log de alterações das reservas)
-- ----------------------------------------------------------------------------
create table if not exists public.historico (
  id              uuid primary key default gen_random_uuid(),
  reserva_id      uuid references public.reservas (id) on delete set null,
  usuario_id      uuid references public.usuarios (id) on delete set null,
  responsavel_id  uuid references public.usuarios (id) on delete set null,
  acao            public.historico_acao not null,
  status_anterior public.reserva_status,
  status_novo     public.reserva_status,
  dados           jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

comment on table public.historico is 'Auditoria das reservas: criação, confirmação, cancelamento, conclusão, alteração e exclusão.';
comment on column public.historico.dados is 'Snapshot JSON da reserva no momento da ação.';
comment on column public.historico.reserva_id is 'Fica nulo se a reserva for excluída; o snapshot permanece em dados.';
comment on column public.historico.usuario_id is 'Dono da reserva (usado nas políticas de leitura).';
comment on column public.historico.responsavel_id is 'Quem executou a ação (cliente ou admin); cai para o dono quando não há sessão.';

create index if not exists historico_reserva_id_idx
  on public.historico (reserva_id, created_at desc);

create index if not exists historico_usuario_id_idx
  on public.historico (usuario_id, created_at desc);

create or replace function public.registrar_historico_reserva()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acao public.historico_acao;
  v_responsavel uuid;
begin
  if tg_op = 'INSERT' then
    v_responsavel := coalesce(public.usuario_atual_id(), new.usuario_id);
    insert into public.historico (reserva_id, usuario_id, responsavel_id, acao, status_anterior, status_novo, dados)
    values (new.id, new.usuario_id, v_responsavel, 'criada', null, new.status, to_jsonb(new));
    return new;
  end if;

  if tg_op = 'UPDATE' then
    v_responsavel := coalesce(public.usuario_atual_id(), new.usuario_id);
    if new.status is distinct from old.status then
      v_acao := case
        when new.status = 'confirmada' then 'confirmada'
        when new.status = 'cancelada' then 'cancelada'
        when new.status = 'concluida' then 'concluida'
        else 'alterada'
      end;

      insert into public.historico (reserva_id, usuario_id, responsavel_id, acao, status_anterior, status_novo, dados)
      values (new.id, new.usuario_id, v_responsavel, v_acao, old.status, new.status,
              jsonb_build_object('antes', to_jsonb(old), 'depois', to_jsonb(new)));
    elsif new.assento is distinct from old.assento
       or new.barco_id is distinct from old.barco_id
       or new.data_viagem is distinct from old.data_viagem then
      insert into public.historico (reserva_id, usuario_id, responsavel_id, acao, status_anterior, status_novo, dados)
      values (new.id, new.usuario_id, v_responsavel, 'alterada', old.status, new.status,
              jsonb_build_object('antes', to_jsonb(old), 'depois', to_jsonb(new)));
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_responsavel := coalesce(public.usuario_atual_id(), old.usuario_id);
    insert into public.historico (reserva_id, usuario_id, responsavel_id, acao, status_anterior, status_novo, dados)
    values (old.id, old.usuario_id, v_responsavel, 'excluida', old.status, null, to_jsonb(old));
    return old;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_historico_reserva on public.reservas;
create trigger trg_historico_reserva
after insert or update on public.reservas
for each row execute function public.registrar_historico_reserva();

-- Exclusão: registra antes do DELETE (a FK de historico.reserva_id usa ON DELETE SET NULL).
drop trigger if exists trg_historico_reserva_delete on public.reservas;
create trigger trg_historico_reserva_delete
before delete on public.reservas
for each row execute function public.registrar_historico_reserva();

-- ----------------------------------------------------------------------------
-- updated_at automático
-- ----------------------------------------------------------------------------
drop trigger if exists trg_usuarios_updated_at on public.usuarios;
create trigger trg_usuarios_updated_at
before update on public.usuarios
for each row execute function public.set_updated_at();

drop trigger if exists trg_barcos_updated_at on public.barcos;
create trigger trg_barcos_updated_at
before update on public.barcos
for each row execute function public.set_updated_at();

drop trigger if exists trg_reservas_updated_at on public.reservas;
create trigger trg_reservas_updated_at
before update on public.reservas
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------
alter table public.empresas  enable row level security;
alter table public.usuarios  enable row level security;
alter table public.barcos    enable row level security;
alter table public.reservas  enable row level security;
alter table public.historico enable row level security;

-- Empresas: leitura pública, escrita apenas para admin.
drop policy if exists "empresas_leitura_publica" on public.empresas;
create policy "empresas_leitura_publica"
  on public.empresas for select
  using (true);

drop policy if exists "empresas_admin_total" on public.empresas;
create policy "empresas_admin_total"
  on public.empresas for all
  using (public.is_admin())
  with check (public.is_admin());

-- Usuários: cada um lê o próprio perfil; admin faz tudo.
drop policy if exists "usuarios_ler_proprio_ou_admin" on public.usuarios;
create policy "usuarios_ler_proprio_ou_admin"
  on public.usuarios for select
  using (id = public.usuario_atual_id() or public.is_admin());

drop policy if exists "usuarios_admin_total" on public.usuarios;
create policy "usuarios_admin_total"
  on public.usuarios for all
  using (public.is_admin())
  with check (public.is_admin());

-- Barcos: leitura pública, escrita apenas para admin.
drop policy if exists "barcos_leitura_publica" on public.barcos;
create policy "barcos_leitura_publica"
  on public.barcos for select
  using (true);

drop policy if exists "barcos_admin_total" on public.barcos;
create policy "barcos_admin_total"
  on public.barcos for all
  using (public.is_admin())
  with check (public.is_admin());

-- Reservas: cliente vê e cria apenas as próprias; admin faz tudo.
drop policy if exists "reservas_ler_proprias_ou_admin" on public.reservas;
create policy "reservas_ler_proprias_ou_admin"
  on public.reservas for select
  using (usuario_id = public.usuario_atual_id() or public.is_admin());

drop policy if exists "reservas_criar_propria" on public.reservas;
create policy "reservas_criar_propria"
  on public.reservas for insert
  with check (usuario_id = public.usuario_atual_id() or public.is_admin());

drop policy if exists "reservas_atualizar_propria" on public.reservas;
create policy "reservas_atualizar_propria"
  on public.reservas for update
  using (usuario_id = public.usuario_atual_id() or public.is_admin())
  with check (usuario_id = public.usuario_atual_id() or public.is_admin());

drop policy if exists "reservas_admin_excluir" on public.reservas;
create policy "reservas_admin_excluir"
  on public.reservas for delete
  using (public.is_admin());

-- Histórico: cada um lê o próprio; escrita só via trigger (security definer).
drop policy if exists "historico_ler_proprio_ou_admin" on public.historico;
create policy "historico_ler_proprio_ou_admin"
  on public.historico for select
  using (usuario_id = public.usuario_atual_id() or public.is_admin());

-- ----------------------------------------------------------------------------
-- Views
-- ----------------------------------------------------------------------------
-- Recria as views para que o setup completo possa ser reexecutado mesmo que
-- uma migration posterior já tenha acrescentado colunas a elas.
drop view if exists public.vw_reservas_detalhadas;
drop view if exists public.vw_vendas_por_empresa;
drop view if exists public.vw_assentos_ocupados;

-- Assentos ocupados: expõe somente barco/data/assento (sem dados pessoais),
-- contornando a RLS de reservas de forma intencional.
create or replace view public.vw_assentos_ocupados
with (security_invoker = false) as
select r.barco_id,
       r.data_viagem,
       r.assento
  from public.reservas r
 where r.status in ('pendente', 'confirmada');

comment on view public.vw_assentos_ocupados is 'Mapa público de assentos indisponíveis (sem identificar o cliente).';

-- Reservas detalhadas: respeita a RLS (security_invoker), útil para o dashboard.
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
       e.nome  as empresa_nome
  from public.reservas r
  join public.usuarios u on u.id = r.usuario_id
  join public.barcos b   on b.id = r.barco_id
  join public.empresas e on e.id = b.empresa_id;

comment on view public.vw_reservas_detalhadas is 'Reservas com dados de usuário, barco e empresa.';

-- Vendas por empresa: base do dashboard.
create or replace view public.vw_vendas_por_empresa
with (security_invoker = false) as
select e.id   as empresa_id,
       e.nome as empresa_nome,
       count(r.id) filter (where r.status in ('confirmada', 'concluida'))::integer as total_reservas
  from public.empresas e
  left join public.barcos b   on b.empresa_id = e.id
  left join public.reservas r on r.barco_id = b.id
 group by e.id, e.nome;

comment on view public.vw_vendas_por_empresa is 'Total de reservas confirmadas/concluídas por empresa.';

-- ----------------------------------------------------------------------------
-- Permissões (RLS continua valendo)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.empresas, public.barcos to anon, authenticated;
grant select on public.usuarios to authenticated;
grant select, insert, update, delete on public.reservas to authenticated;
grant select on public.historico to authenticated;

grant select on public.vw_assentos_ocupados to anon, authenticated;
grant select on public.vw_reservas_detalhadas to authenticated;
grant select on public.vw_vendas_por_empresa to authenticated;

grant all on public.empresas, public.usuarios, public.barcos, public.reservas, public.historico to service_role;
grant all on public.vw_assentos_ocupados, public.vw_reservas_detalhadas, public.vw_vendas_por_empresa to service_role;
