// Cria (ou atualiza) os usuários de demonstração no Supabase Auth.
// Usa a SUPABASE_SECRET_KEY apenas localmente — nunca exponha essa chave no app.
//
//   npm run seed:auth
//
import fs from 'node:fs'

const envUrl = new URL('../.env', import.meta.url)
const env = {}
for (const line of fs.readFileSync(envUrl, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '')
}

const url = env.SUPABASE_URL
const secret = env.SUPABASE_SECRET_KEY

if (!url || !secret) {
  console.error('Defina SUPABASE_URL e SUPABASE_SECRET_KEY no .env antes de rodar o seed de auth.')
  process.exit(1)
}

const demoUsers = [
  { email: 'ana@teste.com', password: '123456', nome: 'Ana Silva' },
  { email: 'joao@teste.com', password: '123456', nome: 'João Lima' },
  { email: 'admin@teste.com', password: '123456', nome: 'Admin' },
]

const headers = {
  apikey: secret,
  Authorization: `Bearer ${secret}`,
  'Content-Type': 'application/json',
}

async function listUsers() {
  const response = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1000`, { headers })
  if (!response.ok) throw new Error(`Falha ao listar usuários (${response.status}): ${await response.text()}`)
  const body = await response.json()
  return body.users ?? []
}

/**
 * Liga a conta do Auth ao perfil em public.usuarios pelo e-mail.
 * Ignora falhas (ex.: tabelas ainda não criadas) para não travar o seed.
 */
async function linkProfile(user) {
  const response = await fetch(
    `${url}/rest/v1/usuarios?email=eq.${encodeURIComponent(user.email)}`,
    {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ auth_user_id: user.id }),
    },
  )
  if (!response.ok) {
    console.warn(`  aviso: não foi possível ligar o perfil de ${user.email}: ${response.status}`)
  }
}

async function main() {
  const existing = await listUsers()
  console.log(`Usuários encontrados no Auth: ${existing.length}`)

  for (const user of demoUsers) {
    const found = existing.find((item) => String(item.email).toLowerCase() === user.email)
    const payload = {
      email: user.email,
      password: user.password,
      email_confirm: true,
      user_metadata: { nome: user.nome },
    }

    const response = found
      ? await fetch(`${url}/auth/v1/admin/users/${found.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload),
        })
      : await fetch(`${url}/auth/v1/admin/users`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        })

    if (!response.ok) {
      throw new Error(`${user.email}: ${response.status} ${await response.text()}`)
    }

    const saved = await response.json()
    await linkProfile({ email: user.email, id: saved.id ?? found?.id })
    console.log(`${found ? 'Atualizado' : 'Criado'}: ${user.email} (senha ${user.password})`)
  }

  console.log('\nPronto. Faça login no app com ana@teste.com / 123456.')
}

main().catch((error) => {
  console.error(error.message ?? error)
  process.exit(1)
})
