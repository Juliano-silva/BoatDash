import './style.css'
import {
  cancelReservation,
  describeError,
  fetchDashboard,
  fetchHistory,
  fetchReservation,
  fetchReservations,
  getSignedInProfile,
  payReservation,
  signIn,
  signOut,
  signUp,
  fetchCatalog,
  fetchAuthSettings,
} from './api'
import { isSupabaseConfigured } from './supabase'
import type {
  Boat,
  Company,
  CompanySales,
  HistoryEntry,
  PaymentMethod,
  Profile,
  ReservationDetail,
  View,
} from './types'

const app = document.querySelector<HTMLDivElement>('#app')!

type Notice = { tone: 'success' | 'error'; text: string }

type CartItem = {
  boatId: string
  date: string
  seat: string
  boatName: string
  companyName: string
  origin: string
  destination: string
  departure: string
  priceCents: number
}

type State = {
  view: View
  profile: Profile | null
  companies: Company[]
  boats: Boat[]
  date: string
  boatId: string | null
  /** Assentos marcados no mapa, ainda não adicionados ao carrinho. */
  selectedSeats: string[]
  cart: CartItem[]
  method: PaymentMethod
  notice: Notice | null
  loading: boolean
  loginEmail: string
  registerName: string
  registerEmail: string
  emailConfirmationRequired: boolean
  reservations: ReservationDetail[]
  history: HistoryEntry[]
  sales: CompanySales[]
  justBooked: ReservationDetail[]
}

const today = todayISO()

let state: State = {
  view: 'login',
  profile: null,
  companies: [],
  boats: [],
  date: today,
  boatId: null,
  selectedSeats: [],
  cart: [],
  method: 'pix',
  notice: null,
  loading: false,
  loginEmail: '',
  registerName: '',
  registerEmail: '',
  emailConfirmationRequired: true,
  reservations: [],
  history: [],
  sales: [],
  justBooked: [],
}

const methods: { id: PaymentMethod; label: string; icon: string; hint: string }[] = [
  { id: 'pix', label: 'Pix', icon: '⚡', hint: 'Aprovação imediata' },
  { id: 'cartao_credito', label: 'Cartão de crédito', icon: '💳', hint: 'À vista (simulado)' },
  { id: 'cartao_debito', label: 'Cartão de débito', icon: '💳', hint: 'Débito (simulado)' },
  { id: 'boleto', label: 'Boleto', icon: '🧾', hint: 'Aprovação imediata (simulado)' },
]

function render() {
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">⚓</span> BoatBook</div>
      ${state.profile ? `
        <div class="nav">
          <button data-nav="boats" class="${activeNav('boats')}">Barcos</button>
          <button data-nav="reservations" class="${activeNav('reservations')}">Minhas reservas</button>
          <button data-nav="dashboard" class="${activeNav('dashboard')}">Dashboard</button>
          <button data-nav="cart" class="cart-btn ${activeNav('cart')}" title="Carrinho" aria-label="Carrinho com ${state.cart.length} assento(s)">
            <svg class="cart-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3h2.2l2.2 11.2a1.8 1.8 0 0 0 1.8 1.4h8.7a1.8 1.8 0 0 0 1.8-1.4L21 7H6"/></svg>
            <span class="cart-label">Carrinho</span>
            ${state.cart.length ? `<span class="cart-count">${state.cart.length}</span>` : ''}
          </button>
          <span class="user-chip" title="Sessão ativa: ${escapeHtml(state.profile.name)} &lt;${escapeHtml(state.profile.email)}&gt;">
            <span class="user-avatar" aria-hidden="true">${escapeHtml(initials(state.profile.name))}</span>
            <span class="user-meta">
              <span class="user-name">
                <span class="user-label">${escapeHtml(state.profile.name)}</span>
                ${state.profile.kind === 'admin' ? '<span class="user-role">admin</span>' : ''}
              </span>
              <span class="user-email">${escapeHtml(state.profile.email)}</span>
            </span>
            <span class="user-status" role="img" aria-label="Sessão ativa" title="Sessão ativa"></span>
          </span>
          <button data-action="logout" class="ghost">Sair</button>
        </div>` : ''}
    </header>
    <main>${body()}</main>
    ${state.loading ? '<div class="busy" role="status" aria-live="polite"><span class="spinner"></span>Processando…</div>' : ''}
  `
  bind()
}

function activeNav(view: View): string {
  if (view === 'boats') return ['boats', 'seats', 'confirmation'].includes(state.view) ? 'active' : ''
  if (view === 'cart') return ['cart', 'checkout'].includes(state.view) ? 'active' : ''
  return state.view === view ? 'active' : ''
}

function backButton(target: View, label: string): string {
  return `<button class="back" data-back="${target}">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
    <span>${label}</span>
  </button>`
}

function body(): string {
  switch (state.view) {
    case 'login': return loginView()
    case 'register': return registerView()
    case 'boats': return boatsView()
    case 'seats': return seatsView()
    case 'cart': return cartView()
    case 'checkout': return checkoutView()
    case 'confirmation': return confirmationView()
    case 'reservations': return reservationsView()
    case 'dashboard': return dashboardView()
  }
}

function noticeHtml(): string {
  if (!state.notice) return ''
  return `<p class="msg ${state.notice.tone}" role="alert">${escapeHtml(state.notice.text)}</p>`
}

function loginView(): string {
  return `
    <section class="auth-card card">
      <div class="auth-icon">⚓</div>
      <h1>Bem-vindo ao BoatBook</h1>
      <p class="muted">Entre para reservar sua viagem de barco.</p>
      ${noticeHtml()}
      <form id="login-form">
        <label>E-mail
          <input name="email" type="email" placeholder="ana@teste.com" value="${escapeHtml(state.loginEmail)}" autocomplete="email" required />
        </label>
        <label>Senha
          <input name="password" type="password" placeholder="123456" autocomplete="current-password" required />
        </label>
        <button type="submit" class="primary" ${state.loading ? 'disabled' : ''}>Entrar</button>
      </form>
      <p class="auth-alt">Não tem conta? <button type="button" class="link" data-nav="register">Criar conta</button></p>
      <p class="hint">Teste: <b>ana@teste.com</b> · <b>joao@teste.com</b> · <b>admin@teste.com</b><br />Senha: <b>123456</b></p>
      <p class="hint tiny">Login via Supabase Auth · conexão segura com RLS</p>
    </section>`
}

function registerView(): string {
  return `
    <section class="auth-card card">
      <div class="auth-icon">⚓</div>
      <h1>Crie sua conta</h1>
      <p class="muted">Cadastre-se para reservar sua viagem de barco.</p>
      ${noticeHtml()}
      <form id="register-form">
        <label>Nome completo
          <input name="name" type="text" placeholder="Seu nome" value="${escapeHtml(state.registerName)}" autocomplete="name" minlength="2" required />
        </label>
        <label>E-mail
          <input name="email" type="email" placeholder="voce@email.com" value="${escapeHtml(state.registerEmail)}" autocomplete="email" required />
        </label>
        <label>Senha
          <input name="password" type="password" placeholder="Mínimo de 6 caracteres" autocomplete="new-password" minlength="6" required />
        </label>
        <label>Confirmar senha
          <input name="confirm" type="password" placeholder="Repita a senha" autocomplete="new-password" minlength="6" required />
        </label>
        <button type="submit" class="primary" ${state.loading ? 'disabled' : ''}>Criar conta</button>
      </form>
      <p class="auth-alt">Já tem conta? <button type="button" class="link" data-nav="login">Entrar</button></p>
      <p class="hint tiny">${state.emailConfirmationRequired
        ? 'Você receberá um e-mail do Supabase para confirmar o cadastro antes do primeiro login.'
        : 'Cadastro imediato: sua conta é criada e você já entra — sem confirmação por e-mail.'}</p>
    </section>`
}

function boatsView(): string {
  const date = formatDate(state.date)
  return `
    <section class="page">
      <div class="page-head">
        <div>
          <h1>Escolha seu barco</h1>
          <p class="muted">Viagens para ${date}. Selecione uma para escolher o assento.</p>
        </div>
        <label class="date-field">Data da viagem
          <input id="travel-date" type="date" min="${todayISO()}" value="${state.date}" />
        </label>
      </div>
      ${noticeHtml()}
      ${state.boats.length ? `<div class="grid">
        ${state.boats.map((boat) => {
          const company = state.companies.find((c) => c.id === boat.companyId)
          const capacity = boat.rows * boat.seatsPerRow
          const free = Math.max(0, capacity - boat.occupied.length)
          const soldOut = free === 0
          return `
            <article class="card boat-card">
              <div class="boat-top">
                <div class="boat-icon">⛵</div>
                <span class="tag">${escapeHtml(company?.name ?? 'Empresa')}</span>
              </div>
              <h2>${escapeHtml(boat.name)}</h2>
              <p class="route">${escapeHtml(boat.origin)} <span>→</span> ${escapeHtml(boat.destination)}</p>
              <p class="muted">Saída às ${escapeHtml(boat.departure)} · ${free} de ${capacity} assentos livres</p>
              <p class="boat-price">${formatMoney(boat.priceCents)} <span class="muted">/ assento</span></p>
              <button class="primary" data-boat="${boat.id}" ${soldOut ? 'disabled' : ''}>
                ${soldOut ? 'Esgotado para esta data' : 'Selecionar assentos'}
              </button>
            </article>`
        }).join('')}
      </div>` : `<div class="card empty"><p>Nenhum barco disponível. Aplique as migrations e o seed do Supabase.</p></div>`}
    </section>`
}

function seatsView(): string {
  const boat = currentBoat()
  if (!boat) return boatsView()

  const labels = 'ABCDEFGHIJ'.split('')
  const taken = new Set(boat.occupied)
  const half = Math.ceil(boat.seatsPerRow / 2)
  const mine = state.reservations.filter(
    (r) =>
      r.userId === state.profile?.id &&
      r.boatId === boat.id &&
      r.travelDate === state.date &&
      (r.status === 'pendente' || r.status === 'confirmada'),
  )
  const inCart = new Set(
    state.cart.filter((item) => item.boatId === boat.id && item.date === state.date).map((item) => item.seat),
  )
  const selected = new Set(state.selectedSeats)

  const rows = Array.from({ length: boat.rows }, (_, row) => {
    const seats = Array.from({ length: boat.seatsPerRow }, (_, col) => {
      const seat = `${row + 1}${labels[col]}`
      const isMine = mine.some((r) => r.seat === seat)
      const isTaken = !isMine && taken.has(seat)
      const isInCart = !isMine && !isTaken && inCart.has(seat)
      const isSelected = !isMine && !isTaken && !isInCart && selected.has(seat)
      const cls = isMine ? 'mine' : isTaken ? 'occupied' : isInCart ? 'in-cart' : isSelected ? 'selected' : 'free'
      const status = isMine
        ? 'seu assento'
        : isTaken
          ? 'ocupado'
          : isInCart
            ? 'no carrinho'
            : isSelected
              ? 'selecionado'
              : 'disponível'
      const disabled = isMine || isTaken || isInCart
      return `<button class="seat ${cls}" data-seat="${seat}" ${disabled ? 'disabled' : ''} aria-pressed="${isSelected}" title="Assento ${seat} · ${status}" aria-label="Assento ${seat}, ${status}">${seat}</button>`
    })
    return `
      <div class="seat-row" style="--row-w:${rowWidth(row, boat.rows)}">
        <div class="seat-group">${seats.slice(0, half).join('')}</div>
        <div class="row-aisle"><span>${row + 1}</span></div>
        <div class="seat-group">${seats.slice(half).join('')}</div>
      </div>`
  }).join('')

  const selectedTotal = state.selectedSeats.length * boat.priceCents

  return `
    <section class="page">
      ${backButton('boats', 'Voltar aos barcos')}
      <div class="page-head">
        <div>
          <h1>Escolha seu assento</h1>
          <p class="muted">${escapeHtml(boat.name)} · ${escapeHtml(boat.origin)} → ${escapeHtml(boat.destination)} · ${formatDate(state.date)} · ${formatMoney(boat.priceCents)}</p>
        </div>
        <div class="legend">
          <span><i class="dot free"></i> Disponível</span>
          <span><i class="dot selected"></i> Selecionado</span>
          <span><i class="dot in-cart"></i> No carrinho</span>
          <span><i class="dot occupied"></i> Ocupado</span>
          <span><i class="dot mine"></i> Seu assento</span>
        </div>
      </div>
      ${noticeHtml()}
      <div class="boat-wrap">
        <div class="boat" role="group" aria-label="Mapa de assentos do ${escapeHtml(boat.name)}">
          <div class="deck">
            <div class="deck-bow">
              <span class="helm" aria-hidden="true">⚓</span>
              <span class="deck-caption">Proa</span>
            </div>
            <div class="deck-rows">${rows}</div>
            <div class="deck-stern">
              <span class="deck-caption">Popa</span>
            </div>
          </div>
        </div>
        <p class="muted center">Clique nos assentos <b>verdes</b> para selecionar. Depois é só adicionar ao carrinho. Assentos <b>vermelhos</b> já estão ocupados.</p>
      </div>
      <div class="card cart-bar">
        <div>
          <h3>Carrinho</h3>
          ${state.selectedSeats.length
            ? `<p class="muted">Selecionado: ${state.selectedSeats.map((seat) => `<span class="seat-chip">${escapeHtml(seat)}</span>`).join(' ')} · <b>${formatMoney(selectedTotal)}</b></p>`
            : '<p class="muted">Nenhum assento selecionado. Clique nos assentos verdes no mapa.</p>'}
          ${state.cart.length ? `<p class="muted small">Você já tem ${state.cart.length} assento(s) no carrinho.</p>` : ''}
        </div>
        <div class="cart-bar-actions">
          <button class="primary" id="add-to-cart" ${state.selectedSeats.length ? '' : 'disabled'}>
            Adicionar ao carrinho${state.selectedSeats.length ? ` · ${formatMoney(selectedTotal)}` : ''}
          </button>
          <button class="ghost" data-nav="cart">Ver carrinho${state.cart.length ? ` (${state.cart.length})` : ''}</button>
        </div>
      </div>
      <div class="card my-reservations">
        <h3>Suas reservas neste barco</h3>
        ${mine.length
          ? mine.map((r) => `<p>Assento <b>${escapeHtml(r.seat)}</b> · ${formatDate(r.travelDate)} · ${statusChip(r.status)}</p>`).join('')
          : '<p class="muted">Nenhuma para esta data.</p>'}
      </div>
    </section>`
}

function cartView(): string {
  const total = state.cart.reduce((sum, item) => sum + item.priceCents, 0)

  return `
    <section class="page">
      <div class="page-head">
        <div>
          <h1>Seu carrinho</h1>
          <p class="muted">${state.cart.length
            ? `${state.cart.length} assento(s) reservado(s) para compra.`
            : 'Seu carrinho está vazio.'}</p>
        </div>
        <button class="ghost" data-back="boats">Continuar comprando</button>
      </div>
      ${noticeHtml()}
      ${state.cart.length ? `
        <div class="cart-layout">
          <div class="card cart-list">
            ${state.cart.map((item, index) => `
              <article class="cart-item">
                <span class="cart-seat">${escapeHtml(item.seat)}</span>
                <div class="cart-info">
                  <b>${escapeHtml(item.boatName)}</b>
                  <small>${escapeHtml(item.companyName)} · ${escapeHtml(item.origin)} → ${escapeHtml(item.destination)}</small>
                  <small>${formatDate(item.date)} · saída às ${escapeHtml(item.departure)}</small>
                </div>
                <b class="cart-price">${formatMoney(item.priceCents)}</b>
                <button class="ghost danger cart-remove" data-remove-cart="${index}" aria-label="Remover o assento ${escapeHtml(item.seat)} do carrinho">Remover</button>
              </article>`).join('')}
          </div>
          <aside class="card cart-summary">
            <h2>Resumo</h2>
            <dl class="summary-list">
              <div><dt>Assentos</dt><dd>${state.cart.length}</dd></div>
              <div><dt>Taxa de serviço</dt><dd>Grátis</dd></div>
            </dl>
            <div class="summary-total">
              <span>Total</span>
              <strong>${formatMoney(total)}</strong>
            </div>
            <button class="primary block" data-nav="checkout">Comprar</button>
            <p class="hint center">Você escolhe a forma de pagamento na próxima etapa.</p>
          </aside>
        </div>` : `
        <div class="card empty">
          <p>Nenhum assento no carrinho ainda.</p>
          <button class="primary" data-back="boats">Escolher assentos</button>
        </div>`}
    </section>`
}

/** Largura de cada fileira: estreita na proa, abre no meio e afina um pouco na popa. */
function rowWidth(index: number, total: number): string {
  const t = total <= 1 ? 0 : index / (total - 1)
  const bow = 0.64
  const mid = 0.95
  const width = t < 0.55
    ? bow + (mid - bow) * Math.sin((t / 0.55) * (Math.PI / 2))
    : mid - (t - 0.55) * 0.06
  return width.toFixed(3)
}

function checkoutView(): string {
  if (!state.cart.length) return cartView()

  const method = methods.find((m) => m.id === state.method) ?? methods[0]
  const total = state.cart.reduce((sum, item) => sum + item.priceCents, 0)
  const count = state.cart.length

  return `
    <section class="page">
      ${backButton('cart', 'Voltar ao carrinho')}
      <div class="page-head">
        <div>
          <h1>Confirmar pagamento</h1>
          <p class="muted">Revise os assentos e escolha a forma de pagamento.</p>
        </div>
        <span class="pill">Ambiente de demonstração</span>
      </div>
      ${noticeHtml()}
      <div class="checkout">
        <div class="card summary">
          <h2>Resumo da compra</h2>
          <div class="checkout-items">
            ${state.cart.map((item) => `
              <div class="checkout-item">
                <span class="cart-seat">${escapeHtml(item.seat)}</span>
                <div class="cart-info">
                  <b>${escapeHtml(item.boatName)}</b>
                  <small>${escapeHtml(item.companyName)} · ${formatDate(item.date)} · saída às ${escapeHtml(item.departure)}</small>
                </div>
                <b>${formatMoney(item.priceCents)}</b>
              </div>`).join('')}
          </div>
          <dl class="summary-list">
            <div><dt>Passageiro</dt><dd>${escapeHtml(state.profile?.name ?? '')}</dd></div>
          </dl>
          <div class="summary-total">
            <span>Total a pagar</span>
            <strong>${formatMoney(total)}</strong>
          </div>
        </div>

        <div class="card payment">
          <h2>Forma de pagamento</h2>
          <p class="muted">Escolha como deseja pagar.</p>
          <div class="method-grid">
            ${methods.map((m) => `
              <button type="button" class="method ${m.id === state.method ? 'selected' : ''}" data-method="${m.id}" aria-pressed="${m.id === state.method}">
                <span class="method-icon">${m.icon}</span>
                <span class="method-text"><b>${m.label}</b><small>${m.hint}</small></span>
                <span class="method-check">${m.id === state.method ? '✓' : ''}</span>
              </button>`).join('')}
          </div>
          <p class="sim-note">🔒 Pagamento simulado: nenhum dado de cartão é solicitado ou armazenado. O banco registra as reservas e os pagamentos aprovados em uma única transação por assento.</p>
          <button class="primary block pay-button" id="pay-button" ${state.loading ? 'disabled' : ''}>
            Comprar ${formatMoney(total)} com ${escapeHtml(method.label)}
          </button>
          <p class="hint center">Ao confirmar, ${count === 1
            ? `o assento ${escapeHtml(state.cart[0]!.seat)} fica reservado`
            : `os ${count} assentos ficam reservados`} para você.</p>
        </div>
      </div>
    </section>`
}

function confirmationView(): string {
  const reservations = state.justBooked
  if (!reservations.length) return boatsView()
  const multiple = reservations.length > 1
  const total = reservations.reduce((sum, reservation) => sum + reservation.priceCents, 0)
  const entries = reservations
    .flatMap((reservation) => historyFor(reservation.id).map((entry) => ({ ...entry, seat: reservation.seat })))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  return `
    <section class="page narrow">
      ${noticeHtml()}
      <div class="success-head">
        <div class="success-icon" aria-hidden="true">✓</div>
        <h1>${multiple ? 'Pagamentos aprovados!' : 'Pagamento aprovado!'}</h1>
        <p class="muted">${multiple
          ? `${reservations.length} assentos confirmados e garantidos.`
          : 'Sua reserva foi confirmada e o assento está garantido.'}</p>
      </div>

      <div class="ticket-list">
        ${reservations.map((reservation) => `
          <div class="card ticket">
            <div class="ticket-head">
              <div>
                <span class="tag">${escapeHtml(reservation.companyName)}</span>
                <h2>${escapeHtml(reservation.boatName)}</h2>
                <p class="route">${escapeHtml(reservation.origin)} <span>→</span> ${escapeHtml(reservation.destination)}</p>
              </div>
              <div class="ticket-seat">
                <span>Assento</span>
                <strong>${escapeHtml(reservation.seat)}</strong>
              </div>
            </div>
            <div class="ticket-cut" aria-hidden="true"></div>
            <dl class="summary-list two">
              <div><dt>Data</dt><dd>${formatDate(reservation.travelDate)}</dd></div>
              <div><dt>Saída</dt><dd>${escapeHtml(reservation.departure)}</dd></div>
              <div><dt>Passageiro</dt><dd>${escapeHtml(reservation.userName)}</dd></div>
              <div><dt>Valor pago</dt><dd>${formatMoney(reservation.priceCents)}</dd></div>
              <div><dt>Pagamento</dt><dd>${paymentLabel(reservation)}</dd></div>
              <div><dt>Status</dt><dd>${statusChip(reservation.status)}</dd></div>
            </dl>
            <p class="ticket-code">Código da reserva <b>${shortCode(reservation.id)}</b></p>
          </div>`).join('')}
      </div>

      ${multiple ? `<div class="card total-card">
        <span>Total pago</span>
        <strong>${formatMoney(total)}</strong>
      </div>` : ''}

      <div class="card history-card">
        <h3>Histórico ${multiple ? 'das reservas' : 'da reserva'}</h3>
        ${entries.length ? `<ol class="timeline">${entries.map((entry) => `
          <li>
            <span class="timeline-dot ${entry.action}"></span>
            <div>
              <b>${actionLabel(entry.action)} <span class="muted">· assento ${escapeHtml(entry.seat)}</span></b>
              <small>${formatDateTime(entry.createdAt)}${entry.fromStatus && entry.toStatus ? ` · ${statusText(entry.fromStatus)} → ${statusText(entry.toStatus)}` : ''}</small>
            </div>
          </li>`).join('')}</ol>` : '<p class="muted">O histórico será exibido aqui.</p>'}
      </div>

      <div class="actions">
        <button class="primary" data-nav="reservations">Ver minhas reservas</button>
        <button class="ghost" data-nav="boats">Escolher outro barco</button>
      </div>
    </section>`
}

function reservationsView(): string {
  const isAdmin = state.profile?.kind === 'admin'
  const list = state.reservations
  return `
    <section class="page">
      <div class="page-head">
        <div>
          <h1>${isAdmin ? 'Todas as reservas' : 'Minhas reservas'}</h1>
          <p class="muted">${isAdmin ? 'Como administrador, você vê as reservas de todos os clientes.' : 'Acompanhe pagamentos, status e histórico das suas viagens.'}</p>
        </div>
        <button class="ghost" data-nav="boats">+ Nova reserva</button>
      </div>
      ${noticeHtml()}
      ${list.length ? `<div class="reservation-list">
        ${list.map((r) => {
          const entries = historyFor(r.id)
          const active = r.status === 'pendente' || r.status === 'confirmada'
          const showUser = isAdmin && r.userId !== state.profile?.id
          return `
            <article class="card reservation-card">
              <div class="reservation-head">
                <div>
                  <h2>${escapeHtml(r.boatName)} <span class="muted">· ${escapeHtml(r.companyName)}</span></h2>
                  <p class="muted">${escapeHtml(r.origin)} → ${escapeHtml(r.destination)} · ${formatDate(r.travelDate)} às ${escapeHtml(r.departure)}</p>
                </div>
                ${statusChip(r.status)}
              </div>
              <div class="reservation-grid">
                <div><span class="label">Assento</span><b>${escapeHtml(r.seat)}</b></div>
                <div><span class="label">Valor</span><b>${formatMoney(r.priceCents)}</b></div>
                <div><span class="label">Pagamento</span><b>${paymentLabel(r)}</b></div>
                ${showUser ? `<div><span class="label">Cliente</span><b>${escapeHtml(r.userName)}</b><br /><small class="muted">${escapeHtml(r.userEmail)}</small></div>` : ''}
                <div><span class="label">Código</span><b>${shortCode(r.id)}</b></div>
                <div><span class="label">Reservada em</span><b>${formatDateTime(r.createdAt)}</b></div>
              </div>
              ${entries.length ? `<details class="history-details">
                <summary>Histórico (${entries.length})</summary>
                <ol class="timeline">${entries.map((entry) => `
                  <li>
                    <span class="timeline-dot ${entry.action}"></span>
                    <div><b>${actionLabel(entry.action)}</b><small>${formatDateTime(entry.createdAt)}</small></div>
                  </li>`).join('')}</ol>
              </details>` : ''}
              ${active ? `<div class="reservation-actions"><button class="ghost danger" data-cancel="${r.id}">Cancelar reserva</button></div>` : ''}
            </article>`
        }).join('')}
      </div>` : `<div class="card empty"><p class="muted">Nenhuma reserva ainda.</p><button class="primary" data-nav="boats">Escolher um barco</button></div>`}
    </section>`
}

function dashboardView(): string {
  const isAdmin = state.profile?.kind === 'admin'
  const sales = state.sales
  const totalReservations = sales.reduce((sum, item) => sum + item.totalReservations, 0)
  const revenue = sales.reduce((sum, item) => sum + item.revenueCents, 0)
  const max = Math.max(1, ...sales.map((item) => item.totalReservations))
  const latest = state.reservations.slice(0, 10)

  return `
    <section class="page">
      <div class="page-head">
        <div>
          <h1>Dashboard de vendas</h1>
          <p class="muted">${isAdmin ? 'Reservas confirmadas de todos os clientes.' : 'Visão geral por empresa; a lista abaixo mostra apenas as suas reservas.'}</p>
        </div>
      </div>
      ${noticeHtml()}
      <div class="stats">
        <div class="card stat"><span>Reservas confirmadas</span><strong>${totalReservations}</strong></div>
        <div class="card stat"><span>Receita</span><strong class="money">${formatMoney(revenue)}</strong></div>
        <div class="card stat"><span>Empresas</span><strong>${sales.length || state.companies.length}</strong></div>
        <div class="card stat"><span>Barcos</span><strong>${state.boats.length}</strong></div>
      </div>
      <div class="card chart-card">
        <h2>Vendas por empresa</h2>
        ${sales.length ? sales.map((item) => `
          <div class="bar-row">
            <div class="bar-label">${escapeHtml(item.companyName)}<small>${formatMoney(item.revenueCents)}</small></div>
            <div class="bar-track"><div class="bar-fill" style="width:${(item.totalReservations / max) * 100}%"></div></div>
            <div class="bar-value">${item.totalReservations}</div>
          </div>`).join('') : '<p class="muted">Sem dados de vendas.</p>'}
      </div>
      <div class="card table-card">
        <h2>Últimas reservas</h2>
        ${latest.length ? `<div class="table-wrap">
          <table>
            <thead><tr><th>Cliente</th><th>Barco</th><th>Assento</th><th>Empresa</th><th>Viagem</th><th>Status</th><th>Valor</th></tr></thead>
            <tbody>${latest.map((r) => `
              <tr>
                <td>${escapeHtml(r.userName)}</td>
                <td>${escapeHtml(r.boatName)}</td>
                <td><b>${escapeHtml(r.seat)}</b></td>
                <td>${escapeHtml(r.companyName)}</td>
                <td>${formatDate(r.travelDate)}</td>
                <td>${statusChip(r.status)}</td>
                <td>${formatMoney(r.priceCents)}</td>
              </tr>`).join('')}</tbody>
          </table>
        </div>` : '<p class="muted">Nenhuma reserva ainda.</p>'}
      </div>
    </section>`
}

/* -------------------------------------------------------------------------- */
/* Ações                                                                      */
/* -------------------------------------------------------------------------- */

async function run(action: () => Promise<void>) {
  state.loading = true
  state.notice = null
  render()
  try {
    await action()
  } catch (error) {
    state.notice = { tone: 'error', text: describeError(error) }
  } finally {
    state.loading = false
    render()
  }
}

async function loadData() {
  const [catalog, reservations, history] = await Promise.all([
    fetchCatalog(state.date),
    fetchReservations(),
    fetchHistory(),
  ])
  state.companies = catalog.companies
  state.boats = catalog.boats
  state.reservations = reservations
  state.history = history
}

function navigate(view: View) {
  if (view === 'boats') {
    go('boats')
    return
  }
  if (view === 'reservations') {
    state.view = 'reservations'
    void run(async () => {
      const [reservations, history] = await Promise.all([fetchReservations(), fetchHistory()])
      state.reservations = reservations
      state.history = history
    })
    return
  }
  if (view === 'dashboard') {
    state.view = 'dashboard'
    void run(async () => {
      const data = await fetchDashboard()
      state.sales = data.sales
      state.reservations = data.reservations
    })
    return
  }
  go(view)
}

function go(view: View) {
  state.view = view
  state.notice = null
  if (view === 'register' && state.loginEmail && !state.registerEmail) {
    state.registerEmail = state.loginEmail
  }
  if (view === 'login' && state.registerEmail && !state.loginEmail) {
    state.loginEmail = state.registerEmail
  }
  if (view === 'boats') {
    state.boatId = null
    state.selectedSeats = []
    if (!state.loading) {
      void run(async () => { await loadData() })
      return
    }
  }
  render()
}

function currentBoat(): Boat | undefined {
  return state.boats.find((boat) => boat.id === state.boatId)
}

function historyFor(reservationId: string): HistoryEntry[] {
  return state.history
    .filter((entry) => entry.reservationId === reservationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function bind() {
  app.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav as View))
  })

  app.querySelector<HTMLButtonElement>('[data-action="logout"]')?.addEventListener('click', () => {
    void run(async () => {
      await signOut()
      const date = state.date
      state = {
        view: 'login',
        profile: null,
        companies: [],
        boats: [],
        date,
        boatId: null,
        selectedSeats: [],
        cart: [],
        method: 'pix',
        notice: null,
        loading: false,
        loginEmail: '',
        registerName: '',
        registerEmail: '',
        emailConfirmationRequired: state.emailConfirmationRequired,
        reservations: [],
        history: [],
        sales: [],
        justBooked: [],
      }
    })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((btn) => {
    btn.addEventListener('click', () => go(btn.dataset.back as View))
  })

  app.querySelector<HTMLFormElement>('#login-form')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const data = new FormData(form)
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const password = String(data.get('password') ?? '')
    state.loginEmail = email
    void run(async () => {
      const profile = await signIn(email, password)
      state.profile = profile
      state.view = 'boats'
      await loadData()
      state.notice = { tone: 'success', text: `Bem-vindo(a), ${profile.name}!` }
    })
  })

  app.querySelector<HTMLFormElement>('#register-form')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim().replace(/\s+/g, ' ')
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const password = String(data.get('password') ?? '')
    const confirmation = String(data.get('confirm') ?? '')
    state.registerName = name
    state.registerEmail = email

    void run(async () => {
      if (name.length < 2) throw new Error('Informe seu nome completo.')
      if (password.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.')
      if (password !== confirmation) throw new Error('As senhas não coincidem.')

      const result = await signUp({ name, email, password })

      if (result.needsConfirmation) {
        state.loginEmail = email
        state.view = 'login'
        state.notice = {
          tone: 'success',
          text: `Cadastro criado! Enviamos um link de confirmação para ${email}. Confirme e depois entre.`,
        }
        return
      }

      if (!result.profile) {
        throw new Error('Conta criada, mas não foi possível carregar o perfil. Tente entrar novamente.')
      }

      state.profile = result.profile
      state.view = 'boats'
      await loadData()
      state.notice = { tone: 'success', text: `Conta criada. Bem-vindo(a), ${result.profile.name}!` }
    })
  })

  app.querySelector<HTMLInputElement>('#travel-date')?.addEventListener('change', (event) => {
    const input = event.currentTarget as HTMLInputElement
    const minimum = todayISO()
    state.date = !input.value || input.value < minimum ? minimum : input.value
    void run(async () => { await loadData() })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-boat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.boatId = btn.dataset.boat!
      state.selectedSeats = []
      state.view = 'seats'
      state.notice = null
      render()
    })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-seat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seat = btn.dataset.seat!
      state.selectedSeats = state.selectedSeats.includes(seat)
        ? state.selectedSeats.filter((item) => item !== seat)
        : [...state.selectedSeats, seat]
      state.notice = null
      render()
    })
  })

  app.querySelector<HTMLButtonElement>('#add-to-cart')?.addEventListener('click', () => {
    const boat = currentBoat()
    if (!boat || !state.selectedSeats.length) return
    const company = state.companies.find((c) => c.id === boat.companyId)
    const existing = new Set(state.cart.map((item) => `${item.boatId}|${item.date}|${item.seat}`))
    const additions: CartItem[] = state.selectedSeats
      .filter((seat) => !existing.has(`${boat.id}|${state.date}|${seat}`))
      .map((seat) => ({
        boatId: boat.id,
        date: state.date,
        seat,
        boatName: boat.name,
        companyName: company?.name ?? 'Empresa',
        origin: boat.origin,
        destination: boat.destination,
        departure: boat.departure,
        priceCents: boat.priceCents,
      }))

    if (!additions.length) {
      state.notice = { tone: 'error', text: 'Esses assentos já estão no carrinho.' }
      render()
      return
    }

    state.cart = [...state.cart, ...additions]
    state.selectedSeats = []
    state.notice = {
      tone: 'success',
      text: additions.length === 1
        ? `Assento ${additions[0]!.seat} adicionado ao carrinho.`
        : `${additions.length} assentos adicionados ao carrinho.`,
    }
    render()
  })

  app.querySelectorAll<HTMLButtonElement>('[data-remove-cart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const index = Number(btn.dataset.removeCart)
      if (!Number.isInteger(index) || index < 0 || index >= state.cart.length) return
      const [removed] = state.cart.splice(index, 1)
      state.notice = removed
        ? { tone: 'success', text: `Assento ${removed.seat} removido do carrinho.` }
        : null
      render()
    })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-method]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.method = btn.dataset.method as PaymentMethod
      render()
    })
  })

  app.querySelector<HTMLButtonElement>('#pay-button')?.addEventListener('click', () => {
    if (!state.cart.length) return
    const items = [...state.cart]
    void run(async () => {
      const createdIds: string[] = []
      let failure: { seat: string; message: string } | null = null

      for (const item of items) {
        try {
          const reservationId = await payReservation({
            boatId: item.boatId,
            date: item.date,
            seat: item.seat,
            method: state.method,
          })
          createdIds.push(reservationId)
        } catch (error) {
          failure = { seat: item.seat, message: describeError(error) }
          break
        }
      }

      // Mantém no carrinho o assento que falhou e os que ainda não foram pagos.
      state.cart = items.slice(createdIds.length)
      await loadData()

      const details: ReservationDetail[] = []
      for (const id of createdIds) {
        const detail = state.reservations.find((r) => r.id === id) ?? await fetchReservation(id)
        if (detail) details.push(detail)
      }

      if (details.length) {
        state.justBooked = details
        state.selectedSeats = []
        state.view = 'confirmation'
        state.notice = failure
          ? {
              tone: 'error',
              text: `${details.length} reserva(s) concluída(s), mas o assento ${failure.seat} não está mais disponível. Ele continua no carrinho.`,
            }
          : {
              tone: 'success',
              text: details.length === 1
                ? `Assento ${details[0]!.seat} reservado com sucesso.`
                : `${details.length} assentos reservados com sucesso.`,
            }
        return
      }

      throw new Error(failure
        ? `Não foi possível concluir a compra. Assento ${failure.seat}: ${failure.message}`
        : 'Não foi possível concluir a compra.')
    })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.cancel!
      if (!window.confirm('Cancelar esta reserva? O assento voltará a ficar disponível.')) return
      void run(async () => {
        await cancelReservation(id)
        await loadData()
        state.notice = { tone: 'success', text: 'Reserva cancelada e assento liberado.' }
      })
    })
  })
}

/* -------------------------------------------------------------------------- */
/* Formatação                                                                 */
/* -------------------------------------------------------------------------- */

function todayISO(): string {
  // Usa o mesmo fuso do banco (America/Sao_Paulo) para que "hoje" no app
  // bata com a validação de data da viagem.
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  } catch {
    const now = new Date()
    const offset = now.getTimezoneOffset()
    return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10)
  }
}

function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '⚓'
  const first = parts[0]![0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1]![0] ?? '' : ''
  return (first + last).toUpperCase()
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
}

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function shortCode(id: string): string {
  return id.replace(/-/g, '').slice(0, 8).toUpperCase()
}

function statusText(status: string): string {
  return ({ pendente: 'pendente', confirmada: 'confirmada', cancelada: 'cancelada', concluida: 'concluída' } as Record<string, string>)[status] ?? status
}

function statusChip(status: string): string {
  return `<span class="status ${status}">${statusText(status)}</span>`
}

function paymentLabel(reservation: ReservationDetail): string {
  if (!reservation.paymentMethod) return '<span class="muted">Não registrado</span>'
  const label = methods.find((m) => m.id === reservation.paymentMethod)?.label ?? reservation.paymentMethod
  const status = reservation.paymentStatus === 'aprovado'
    ? 'aprovado'
    : reservation.paymentStatus ?? 'pendente'
  return `${escapeHtml(label)} · <span class="pay-status ${reservation.paymentStatus ?? ''}">${escapeHtml(status)}</span>`
}

function actionLabel(action: string): string {
  return ({
    criada: 'Reserva criada',
    confirmada: 'Pagamento confirmado',
    cancelada: 'Reserva cancelada',
    concluida: 'Viagem concluída',
    alterada: 'Reserva alterada',
    excluida: 'Reserva excluída',
  } as Record<string, string>)[action] ?? action
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/* -------------------------------------------------------------------------- */
/* Inicialização                                                              */
/* -------------------------------------------------------------------------- */

async function boot() {
  if (!isSupabaseConfigured) {
    state.notice = {
      tone: 'error',
      text: 'Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no .env e reinicie o npm run dev.',
    }
    render()
    return
  }

  state.loading = true
  render()
  try {
    const settings = await fetchAuthSettings()
    state.emailConfirmationRequired = settings.emailConfirmationRequired

    const profile = await getSignedInProfile()
    if (profile) {
      state.profile = profile
      state.view = 'boats'
      await loadData()
    }
  } catch (error) {
    state.notice = { tone: 'error', text: describeError(error) }
  } finally {
    state.loading = false
    render()
  }
}

void boot()
