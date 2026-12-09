// Gera supabase/setup.sql concatenando migrations + seed na ordem correta.
// Use este arquivo único no SQL Editor: npm run sql:build
import fs from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8').trim()

const parts = [
  ['Init (tabelas, triggers e RLS)', 'supabase/migrations/20261208120000_init.sql'],
  ['Pagamentos e funções da aplicação', 'supabase/migrations/20261208121000_pagamentos.sql'],
  ['Cadastro de usuários (perfil automático)', 'supabase/migrations/20261208122000_cadastro.sql'],
  ['Dados de demonstração', 'supabase/seed.sql'],
]

const banner = `-- ============================================================================
-- BoatBook · setup completo do banco (gerado por scripts/build-setup-sql.mjs)
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- Também pode ser reexecutado: as migrations e o seed são idempotentes.
--
-- Depois rode "npm run seed:auth" para criar os usuários de teste no Auth.
-- NÃO EDITE ESTE ARQUIVO: altere as migrations/seed e rode "npm run sql:build".
-- ============================================================================
`

const output = `${banner}
${parts.map(([title, file]) => `-- >>> ${title} (${file})\n${read(file)}`).join('\n\n')}\n`

fs.writeFileSync(new URL('supabase/setup.sql', root), output, 'utf8')
console.log('Gerado: supabase/setup.sql')
