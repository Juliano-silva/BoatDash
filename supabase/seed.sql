-- ============================================================================
-- BoatBook · Seed de demonstração
-- Espelha os dados de src/data.ts. Pode ser executado mais de uma vez
-- (usa "on conflict do nothing"), mas foi pensado para um banco novo.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Empresas
-- ----------------------------------------------------------------------------
insert into public.empresas (id, nome) values
  ('e0000000-0000-4000-8000-000000000001', 'Atlântica Navegação'),
  ('e0000000-0000-4000-8000-000000000002', 'Azul Marinho Turismo'),
  ('e0000000-0000-4000-8000-000000000003', 'Horizonte Cruzeiros')
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Usuários (senha de demonstração: 123456)
-- ----------------------------------------------------------------------------
insert into public.usuarios (id, nome, email, senha_hash, tipo) values
  ('c0000000-0000-4000-8000-000000000001', 'Ana Silva',  'ana@teste.com',   extensions.crypt('123456', extensions.gen_salt('bf')), 'cliente'),
  ('c0000000-0000-4000-8000-000000000002', 'João Lima',  'joao@teste.com',  extensions.crypt('123456', extensions.gen_salt('bf')), 'cliente'),
  ('c0000000-0000-4000-8000-000000000003', 'Admin',      'admin@teste.com', extensions.crypt('123456', extensions.gen_salt('bf')), 'admin')
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Barcos
-- ----------------------------------------------------------------------------
insert into public.barcos (id, codigo, empresa_id, nome, origem, destino, partida, fileiras, assentos_por_fileira, preco_centavos) values
  ('b0000000-0000-4000-8000-000000000001', 'b1', 'e0000000-0000-4000-8000-000000000001',
   'Mar Azul', 'Santos', 'Rio de Janeiro', '08:30', 8, 4, 18990),
  ('b0000000-0000-4000-8000-000000000002', 'b2', 'e0000000-0000-4000-8000-000000000002',
   'Vento Sul', 'Rio de Janeiro', 'Ilhabela', '10:15', 6, 4, 24900),
  ('b0000000-0000-4000-8000-000000000003', 'b3', 'e0000000-0000-4000-8000-000000000003',
   'Estrela do Mar', 'Belém', 'Manaus', '14:00', 10, 4, 34990)
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Reservas ocupadas (mesmos assentos de src/data.ts, atribuídos a João)
-- Os triggers de histórico registram a criação de cada uma automaticamente.
-- ----------------------------------------------------------------------------
insert into public.reservas (id, usuario_id, barco_id, data_viagem, assento, status) values
  ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '1A', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '2B', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '3C', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '3D', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '5A', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '6B', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', public.hoje_viagem(), '7D', 'confirmada'),

  ('d0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.hoje_viagem(), '1B', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.hoje_viagem(), '2A', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.hoje_viagem(), '2C', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.hoje_viagem(), '4D', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.hoje_viagem(), '5B', 'confirmada'),

  ('d0000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '1A', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000014', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '1D', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000015', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '2B', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000016', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '4A', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000017', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '4C', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000018', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '6B', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000019', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '8D', 'confirmada'),
  ('d0000000-0000-4000-8000-000000000020', 'c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', public.hoje_viagem(), '9A', 'confirmada')
on conflict do nothing;

-- Mantém as reservas de demonstração na data de hoje (fuso de Brasília).
-- Ajuda quando o seed é reaplicado em outro dia sem recriar as reservas.
update public.reservas r
   set data_viagem = public.hoje_viagem()
 where r.id::text like 'd0000000-0000-4000-8000-%'
   and r.data_viagem <> public.hoje_viagem()
   and r.status = 'confirmada'
   and not exists (
     select 1
       from public.reservas x
      where x.barco_id = r.barco_id
        and x.data_viagem = public.hoje_viagem()
        and x.assento = r.assento
        and x.id <> r.id
   );

-- Preenche o valor pago das reservas de demonstração com o preço do barco.
update public.reservas r
   set valor_centavos = b.preco_centavos
  from public.barcos b
 where b.id = r.barco_id
   and r.valor_centavos is null;

-- Pagamentos aprovados para as reservas de demonstração (um por reserva).
insert into public.pagamentos (
  reserva_id, usuario_id, metodo, status, valor_centavos, codigo_transacao, pago_em
)
select r.id,
       r.usuario_id,
       (array['pix', 'cartao_credito', 'cartao_debito', 'boleto']::public.pagamento_metodo[])[
         1 + (row_number() over (order by r.id) - 1) % 4
       ],
       'aprovado',
       coalesce(r.valor_centavos, 0),
       'SIM-' || upper(substr(replace(r.id::text, '-', ''), 1, 12)),
       now()
  from public.reservas r
 where r.status in ('confirmada', 'concluida')
on conflict (reserva_id) do nothing;
