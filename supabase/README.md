# Banco de dados e integração · BoatBook

Modelagem PostgreSQL do BoatBook no Supabase, já integrada ao app:

- login real via **Supabase Auth**;
- **cadastro de novos clientes** direto no app (sem verificação de e-mail);
- barcos, ocupação de assentos e reservas lidos do banco;
- tela de **confirmar pagamento** e comprovante;
- histórico de auditoria exibido nas reservas;
- dashboard de vendas por empresa.

## Estrutura

| Entidade | Tabela | Papel |
| --- | --- | --- |
| Empresa (apoio) | `empresas` | Dona dos barcos |
| Usuário | `usuarios` | Perfil do cliente/admin ligado a `auth.users` |
| Barco | `barcos` | Catálogo, configuração de assentos e preço |
| Reserva | `reservas` | Assento reservado por usuário/barco/data |
| Pagamento | `pagamentos` | Pagamento simulado aprovado por reserva |
| Histórico | `historico` | Log de auditoria de cada alteração de reserva |

```mermaid
erDiagram
  EMPRESAS ||--o{ BARCOS : "opera"
  USUARIOS ||--o{ RESERVAS : "faz"
  BARCOS ||--o{ RESERVAS : "recebe"
  RESERVAS ||--o| PAGAMENTOS : "tem"
  RESERVAS ||--o{ HISTORICO : "gera"
  USUARIOS ||--o{ HISTORICO : "é dono de"

  EMPRESAS {
    uuid id PK
    text nome
  }
  USUARIOS {
    uuid id PK
    uuid auth_user_id
    text nome
    text email
    usuario_tipo tipo
    boolean ativo
  }
  BARCOS {
    uuid id PK
    text codigo
    uuid empresa_id FK
    text nome
    text origem
    text destino
    time partida
    int fileiras
    int assentos_por_fileira
    int capacidade
    int preco_centavos
  }
  RESERVAS {
    uuid id PK
    uuid usuario_id FK
    uuid barco_id FK
    date data_viagem
    text assento
    reserva_status status
    int valor_centavos
  }
  PAGAMENTOS {
    uuid id PK
    uuid reserva_id FK
    pagamento_metodo metodo
    pagamento_status status
    int valor_centavos
    text codigo_transacao
  }
  HISTORICO {
    uuid id PK
    uuid reserva_id FK
    uuid usuario_id FK
    historico_acao acao
    jsonb dados
  }
```

## Como aplicar

> As migrations **ainda não estão aplicadas** no projeto Supabase do `.env`.
> O app mostra um aviso amigável até isso ser feito.

### 1 · Rodar o SQL no SQL Editor

Abra o painel do Supabase → **SQL Editor** → **New query** e execute **um** dos
caminhos:

- **Arquivo único:** `supabase/setup.sql` (init + pagamentos + seed).
- **Ou na ordem:** `20261208120000_init.sql` → `20261208121000_pagamentos.sql`
  → `20261208122000_cadastro.sql` → `supabase/seed.sql`.

O `setup.sql` é gerado por `npm run sql:build` e pode ser reexecutado sem
duplicar dados (as views são recriadas e o seed usa `on conflict do nothing`).

### 2 · Criar os usuários de demonstração no Auth

O login é feito pelo Supabase Auth, então os usuários de teste precisam existir
em `auth.users`. Com o `.env` preenchido, rode:

```bash
npm run seed:auth
```

Isso cria/atualiza `ana@teste.com`, `joao@teste.com` e `admin@teste.com`, todos
com a senha `123456`.

### 3 · Reiniciar o app

```bash
npm run dev
```

### Opção Supabase CLI

```bash
npx supabase login
npx supabase init
npx supabase link --project-ref kzevxfiiliqpytvtiumz
npx supabase db push
```

Depois rode `supabase/seed.sql` pelo SQL Editor e `npm run seed:auth`.

> O `seed.sql` usa `on conflict do nothing` e pode ser reexecutado sem duplicar
> dados. Ele depende da migration de pagamentos (preços e tabela `pagamentos`).

## Regras de negócio no banco

- `reservas.assento` segue o formato `3C`, é normalizado para maiúsculas e
  validado contra `fileiras` × `assentos_por_fileira` do barco
  (trigger `trg_validar_assento`).
- Um assento só pode ter **uma reserva ativa** por barco/data
  (`reservas_assento_unico`, índice parcial que ignora canceladas).
- Toda criação/alteração/exclusão de reserva gera um registro em `historico`
  com `status_anterior`, `status_novo`, o **responsável** (`responsavel_id`) e
  um snapshot JSON (`dados`).
- `public.reservar_e_pagar(barco, data, assento, método)` cria a reserva como
  `pendente`, registra o pagamento **aprovado** e confirma a reserva na mesma
  transação — se o assento já estiver ocupado, nada é gravado.
- Viagens usam o fuso **America/Sao_Paulo**: `public.hoje_viagem()` devolve a
  data de hoje nesse fuso (o banco roda em UTC) e é usada na validação da data.
- O cadastro (`auth.signUp`) dispara o trigger `on_auth_user_created`, que grava
  o e-mail e o nome em `public.usuarios` imediatamente, mesmo antes da
  confirmação de e-mail ou do primeiro login.
- `public.garantir_perfil()` liga `auth.users.id` ao registro de
  `public.usuarios` pelo e-mail no primeiro login; se não existir, cria o perfil.
- `updated_at` é mantido automaticamente por trigger.
- `barcos.capacidade` é coluna gerada (`fileiras × assentos_por_fileira`).

## Integração no app

| Arquivo | Responsabilidade |
| --- | --- |
| `src/supabase.ts` | Cliente Supabase com a chave publishable |
| `src/api.ts` | Login, perfil, catálogo, reserva/pagamento, histórico e dashboard |
| `src/main.ts` | Telas: login, **cadastro**, barcos, assentos, **pagamento**, comprovante, reservas e dashboard |
| `src/types.ts` | Tipos compartilhados |
| `scripts/seed-auth.mjs` | Cria os usuários de teste no Auth (usa a secret key localmente) |

Fluxo de reserva: escolher data → barco → assento(s) → **adicionar ao carrinho**
→ **comprar** → confirmar pagamento (Pix, crédito, débito ou boleto) →
comprovante com histórico. Dá para comprar vários assentos de uma vez: cada
assento vira uma reserva com seu próprio pagamento. Em “Minhas reservas” é
possível ver o histórico e cancelar (o assento é liberado e a ação fica
registrada).

### Cadastro e confirmação de e-mail

A tela **Criar conta** chama `supabase.auth.signUp` com o nome em
`user_metadata`. O e-mail e o nome vão para `public.usuarios` **na hora do
cadastro**, pelo trigger `on_auth_user_created` (migration de cadastro), sem
depender do primeiro login.

O projeto não usa verificação por e-mail. A migration também instala o trigger
`on_auth_user_auto_confirm`, que confirma a conta logo após o `signUp`. Com
isso o app tenta entrar automaticamente e o nome do cliente já aparece no topo
(header) — sem esperar e-mail de confirmação.

Também é possível desativar **Confirm email** em
*Authentication → Providers → Email* no painel do Supabase. Configure
*Authentication → URL Configuration → Site URL* para `http://localhost:5173`
(ou a URL publicada) para os links de e-mail voltarem ao app.

> Sem reexecutar `supabase/setup.sql` no SQL Editor, o projeto continua com a
> confirmação de e-mail ativada e o cadastro não entra sozinho.

## Segurança

- O front-end usa somente `VITE_SUPABASE_PUBLISHABLE_KEY`. A
  `SUPABASE_SECRET_KEY` é usada apenas pelo script local `seed:auth`.
- As policies assumem **Supabase Auth**: cada cliente vê apenas as próprias
  reservas/pagamentos/histórico; admin vê tudo.
- `vw_assentos_ocupados` expõe somente `barco_id`, `data_viagem` e `assento`
  (sem identificar o cliente) para desenhar o mapa de assentos.
- `vw_reservas_detalhadas` usa `security_invoker`, então respeita a RLS.
- `historico` e `pagamentos` não têm policy de escrita: são gravados apenas por
  funções/triggers `security definer`.

## Consultas úteis

```sql
-- Assentos ocupados de um barco hoje
select assento
  from public.vw_assentos_ocupados
 where barco_id = 'b0000000-0000-4000-8000-000000000001'
   and data_viagem = public.hoje_viagem()
 order by assento;

-- Vendas e receita por empresa (dashboard)
select * from public.vw_vendas_por_empresa order by total_reservas desc;

-- Histórico de uma reserva
select acao, status_anterior, status_novo, created_at
  from public.historico
 where reserva_id = 'd0000000-0000-4000-8000-000000000001'
 order by created_at;

-- Pagamentos aprovados
select r.assento, p.metodo, p.valor_centavos, p.codigo_transacao, p.pago_em
  from public.pagamentos p
  join public.reservas r on r.id = p.reserva_id
 order by p.pago_em desc;

-- Cancelar uma reserva (trigger registra no histórico e libera o assento)
update public.reservas
   set status = 'cancelada'
 where id = 'd0000000-0000-4000-8000-000000000001';
```

## Limitações e próximos passos

- O pagamento é **simulado** (aprovação imediata); para produção, integrar um
  gateway (Stripe/Mercado Pago) via backend e tratar webhooks.
- Não há bloqueio temporário de assento durante o checkout; a garantia é o
  índice único no momento da confirmação.
- Próximos passos naturais: recuperação de senha, edição de perfil, seleção de
  datas futuras no dashboard e relatórios por período.
