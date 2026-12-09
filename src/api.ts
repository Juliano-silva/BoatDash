import { isSupabaseConfigured, supabase, supabasePublishableKey, supabaseUrl } from './supabase'
import type {
  Boat,
  Company,
  CompanySales,
  HistoryAction,
  HistoryEntry,
  PaymentMethod,
  PaymentStatus,
  Profile,
  ReservationDetail,
  ReservationStatus,
} from './types'

type Row = Record<string, any>

function assertConfigured() {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase não configurado. Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no .env e reinicie o servidor.',
    )
  }
}

/** Traduz erros do Supabase/Postgres para mensagens amigáveis. */
export function describeError(error: unknown): string {
  if (!error) return 'Erro inesperado. Tente novamente.'

  const message = typeof error === 'string'
    ? error
    : String((error as { message?: string }).message ?? error)
  const code = String((error as { code?: string }).code ?? '')

  if (/invalid login credentials/i.test(message) || code === 'invalid_credentials') {
    return 'E-mail ou senha inválidos.'
  }
  if (/email not confirmed/i.test(message)) {
    return 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.'
  }
  if (/user already registered|already been registered/i.test(message)) {
    return 'Este e-mail já está cadastrado. Use a tela de login.'
  }
  if (/signups? not allowed|signup.*disabled/i.test(message)) {
    return 'O cadastro está desativado no Supabase. Ative em Authentication → Providers → Email.'
  }
  if (/password should be at least|password.*too short|weak password/i.test(message)) {
    return 'A senha precisa ter pelo menos 6 caracteres.'
  }
  if (/email address .* is invalid|invalid email|email.*invalid format/i.test(message)) {
    return 'Use um e-mail válido (por exemplo, nome@gmail.com). Domínios de teste como example.com são recusados.'
  }
  if (/rate limit|too many requests/i.test(message)) {
    return 'Muitas tentativas. Aguarde um instante e tente novamente.'
  }
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return 'Não foi possível conectar ao Supabase. Verifique sua internet e tente novamente.'
  }
  if (/PGRST202|could not find the function|function .* does not exist/i.test(message)) {
    return 'Banco desatualizado: rode as migrations do Supabase (init + pagamentos).'
  }
  if (/PGRST205|could not find the table|schema cache/i.test(message)) {
    return 'Banco ainda não configurado. Rode as migrations e o seed do Supabase (veja supabase/README.md).'
  }
  if (/jwt expired|invalid jwt|token is expired/i.test(message)) {
    return 'Sessão expirada. Entre novamente.'
  }
  if (/reservas_assento_unico|duplicate key/i.test(message)) {
    return 'Este assento acabou de ser reservado. Escolha outro.'
  }
  if (/row-level security|permission denied/i.test(message)) {
    return 'Você não tem permissão para esta ação.'
  }
  return message
}

function unwrapSingle<T>(data: T | T[] | null): T | null {
  if (Array.isArray(data)) return (data[0] as T) ?? null
  return (data as T) ?? null
}

function mapProfile(row: Row): Profile {
  return {
    id: row.id,
    name: row.nome ?? row.email ?? 'Usuário',
    email: row.email,
    kind: row.tipo === 'admin' ? 'admin' : 'cliente',
  }
}

function mapReservation(row: Row): ReservationDetail {
  return {
    id: row.id,
    userId: row.usuario_id,
    userName: row.usuario_nome,
    userEmail: row.usuario_email,
    boatId: row.barco_id,
    boatName: row.barco_nome,
    companyId: row.empresa_id,
    companyName: row.empresa_nome,
    origin: row.origem,
    destination: row.destino,
    departure: String(row.partida ?? '').slice(0, 5),
    travelDate: String(row.data_viagem ?? '').slice(0, 10),
    seat: row.assento,
    status: row.status as ReservationStatus,
    priceCents: Number(row.valor_centavos ?? 0),
    createdAt: row.created_at,
    paymentMethod: (row.pagamento_metodo as PaymentMethod | null) ?? null,
    paymentStatus: (row.pagamento_status as PaymentStatus | null) ?? null,
  }
}

function mapHistory(row: Row): HistoryEntry {
  return {
    id: row.id,
    reservationId: row.reserva_id ?? null,
    action: row.acao as HistoryAction,
    fromStatus: (row.status_anterior as ReservationStatus | null) ?? null,
    toStatus: (row.status_novo as ReservationStatus | null) ?? null,
    createdAt: row.created_at,
  }
}

/** Restaura a sessão salva e devolve o perfil ligado a auth.users. */
export async function getSignedInProfile(): Promise<Profile | null> {
  assertConfigured()
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(describeError(error))
  if (!data.session) return null
  return loadProfile()
}

export async function signIn(email: string, password: string): Promise<Profile> {
  assertConfigured()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(describeError(error))
  return loadProfile()
}

export type SignUpResult = {
  needsConfirmation: boolean
  profile: Profile | null
}

/**
 * Cria a conta no Supabase Auth. O nome vai em user_metadata para que o trigger
 * on_auth_user_created grave o perfil em public.usuarios e garantir_perfil()
 * ligue o vínculo no primeiro login.
 */
export async function signUp(input: { name: string; email: string; password: string }): Promise<SignUpResult> {
  assertConfigured()
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { nome: input.name } },
  })
  if (error) throw new Error(describeError(error))

  // Com confirmação de e-mail ativa, o Supabase devolve um usuário "fantasma"
  // (sem identities) para não revelar se o e-mail já existe.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('Este e-mail já está cadastrado. Use a tela de login.')
  }

  if (!data.session) {
    // O projeto não exige confirmação por e-mail e o banco confirma a conta
    // logo após o cadastro. Tentamos entrar para já mostrar o usuário no header.
    const { data: login, error: loginError } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    })

    if (!loginError && login.session) {
      const profile = await loadProfile()
      return { needsConfirmation: false, profile }
    }

    return { needsConfirmation: true, profile: null }
  }

  const profile = await loadProfile()
  return { needsConfirmation: false, profile }
}

export type AuthSettings = {
  /** true quando o projeto exige confirmar o e-mail antes do primeiro login. */
  emailConfirmationRequired: boolean
}

/**
 * Lê a configuração pública do Auth para adaptar as mensagens do cadastro.
 * Não é crítico: em caso de falha assume que a confirmação é necessária.
 */
export async function fetchAuthSettings(): Promise<AuthSettings> {
  if (!isSupabaseConfigured) return { emailConfirmationRequired: true }
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabasePublishableKey },
    })
    if (!response.ok) return { emailConfirmationRequired: true }
    const body = (await response.json()) as { mailer_autoconfirm?: boolean }
    return { emailConfirmationRequired: body.mailer_autoconfirm === false }
  } catch {
    return { emailConfirmationRequired: true }
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut()
}

/**
 * Chama a função garantir_perfil(): cria ou vincula o registro em
 * public.usuarios ao usuário autenticado no Supabase Auth.
 */
export async function loadProfile(): Promise<Profile> {
  assertConfigured()
  const { data, error } = await supabase.rpc('garantir_perfil')
  if (error) throw new Error(describeError(error))
  const row = unwrapSingle<Row>(data as Row | Row[] | null)
  if (!row) throw new Error('Perfil não encontrado para este usuário.')
  return mapProfile(row)
}

export async function fetchCatalog(date: string): Promise<{ companies: Company[]; boats: Boat[] }> {
  assertConfigured()
  const [companiesRes, boatsRes, occupiedRes] = await Promise.all([
    supabase.from('empresas').select('id, nome').order('nome'),
    supabase
      .from('barcos')
      .select('id, codigo, nome, empresa_id, origem, destino, partida, fileiras, assentos_por_fileira, preco_centavos')
      .eq('ativo', true)
      .order('nome'),
    supabase
      .from('vw_assentos_ocupados')
      .select('barco_id, assento')
      .eq('data_viagem', date),
  ])

  const error = companiesRes.error ?? boatsRes.error ?? occupiedRes.error
  if (error) throw new Error(describeError(error))

  const companies: Company[] = (companiesRes.data ?? []).map((row: Row) => ({
    id: row.id,
    name: row.nome,
  }))

  const occupiedByBoat = new Map<string, string[]>()
  for (const row of (occupiedRes.data ?? []) as Row[]) {
    const list = occupiedByBoat.get(row.barco_id) ?? []
    list.push(row.assento)
    occupiedByBoat.set(row.barco_id, list)
  }

  const boats: Boat[] = ((boatsRes.data ?? []) as Row[]).map((row) => ({
    id: row.id,
    code: row.codigo,
    name: row.nome,
    companyId: row.empresa_id,
    origin: row.origem,
    destination: row.destino,
    departure: String(row.partida ?? '').slice(0, 5),
    rows: Number(row.fileiras),
    seatsPerRow: Number(row.assentos_por_fileira),
    priceCents: Number(row.preco_centavos ?? 0),
    occupied: (occupiedByBoat.get(row.id) ?? []).sort(),
  }))

  return { companies, boats }
}

/** Cria a reserva e o pagamento aprovado em uma única transação no banco. */
export async function payReservation(input: {
  boatId: string
  date: string
  seat: string
  method: PaymentMethod
}): Promise<string> {
  assertConfigured()
  const { data, error } = await supabase.rpc('reservar_e_pagar', {
    p_barco_id: input.boatId,
    p_data_viagem: input.date,
    p_assento: input.seat,
    p_metodo: input.method,
  })
  if (error) throw new Error(describeError(error))

  const row = unwrapSingle<Row>(data as Row | Row[] | null)
  if (!row?.id) throw new Error('A reserva não foi confirmada. Tente novamente.')
  return row.id as string
}

export async function fetchReservations(): Promise<ReservationDetail[]> {
  assertConfigured()
  const { data, error } = await supabase
    .from('vw_reservas_detalhadas')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw new Error(describeError(error))
  return ((data ?? []) as Row[]).map(mapReservation)
}

export async function fetchReservation(id: string): Promise<ReservationDetail | null> {
  assertConfigured()
  const { data, error } = await supabase
    .from('vw_reservas_detalhadas')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(describeError(error))
  return data ? mapReservation(data as Row) : null
}

export async function fetchHistory(): Promise<HistoryEntry[]> {
  assertConfigured()
  const { data, error } = await supabase
    .from('historico')
    .select('id, reserva_id, acao, status_anterior, status_novo, created_at')
    .order('created_at', { ascending: false })
  if (error) throw new Error(describeError(error))
  return ((data ?? []) as Row[]).map(mapHistory)
}

/** Cancela a reserva; o trigger do banco registra no histórico e libera o assento. */
export async function cancelReservation(id: string): Promise<void> {
  assertConfigured()
  const { error } = await supabase
    .from('reservas')
    .update({ status: 'cancelada' })
    .eq('id', id)
  if (error) throw new Error(describeError(error))
}

export async function fetchDashboard(): Promise<{
  sales: CompanySales[]
  reservations: ReservationDetail[]
}> {
  assertConfigured()
  const [salesRes, reservationsRes] = await Promise.all([
    supabase.from('vw_vendas_por_empresa').select('*').order('total_reservas', { ascending: false }),
    supabase
      .from('vw_reservas_detalhadas')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  const error = salesRes.error ?? reservationsRes.error
  if (error) throw new Error(describeError(error))

  const sales: CompanySales[] = ((salesRes.data ?? []) as Row[]).map((row) => ({
    companyId: row.empresa_id,
    companyName: row.empresa_nome,
    totalReservations: Number(row.total_reservas ?? 0),
    revenueCents: Number(row.receita_centavos ?? 0),
  }))

  return {
    sales,
    reservations: ((reservationsRes.data ?? []) as Row[]).map(mapReservation),
  }
}
