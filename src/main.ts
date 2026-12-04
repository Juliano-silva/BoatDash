import './style.css'
import { boats, companies, companyName, users } from './data'
import { loadState, saveState } from './store'
import type { Reservation, View } from './types'

const app = document.querySelector<HTMLDivElement>('#app')!
let state = loadState()

function render() {
  saveState(state)
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">⚓</span> BoatBook</div>
      ${state.user ? `
        <div class="nav">
          <button data-nav="boats" class="${state.view === 'boats' || state.view === 'seats' ? 'active' : ''}">Barcos</button>
          <button data-nav="dashboard" class="${state.view === 'dashboard' ? 'active' : ''}">Dashboard</button>
          <span class="user-chip">${escapeHtml(state.user.name)}</span>
          <button data-action="logout" class="ghost">Sair</button>
        </div>` : ''}
    </header>
    <main>${body()}</main>
  `
  bind()
}

function body(): string {
  switch (state.view) {
    case 'login': return loginView()
    case 'boats': return boatsView()
    case 'seats': return seatsView()
    case 'dashboard': return dashboardView()
  }
}

function loginView(): string {
  return `
    <section class="auth-card card">
      <div class="auth-icon">⚓</div>
      <h1>Bem-vindo ao BoatBook</h1>
      <p class="muted">Entre para reservar sua viagem de barco.</p>
      ${state.message ? `<p class="msg error">${escapeHtml(state.message)}</p>` : ''}
      <form id="login-form">
        <label>E-mail
          <input name="email" type="email" placeholder="ana@teste.com" required />
        </label>
        <label>Senha
          <input name="password" type="password" placeholder="123456" required />
        </label>
        <button type="submit" class="primary">Entrar</button>
      </form>
      <p class="hint">Teste: <b>ana@teste.com</b> / <b>123456</b></p>
    </section>`
}

function boatsView(): string {
  return `
    <section class="page">
      <div class="page-head">
        <div><h1>Escolha seu barco</h1><p class="muted">Selecione uma viagem para escolher seu assento.</p></div>
      </div>
      ${state.message ? `<p class="msg ${state.message.includes('Reserva') ? 'success' : 'error'}">${escapeHtml(state.message)}</p>` : ''}
      <div class="grid">
        ${boats.map((boat) => {
          const company = companies.find((c) => c.id === boat.companyId)
          const free = boat.rows * boat.seatsPerRow - boat.occupied.length - soldByBoat(boat.id)
          return `
            <article class="card boat-card">
              <div class="boat-top">
                <div class="boat-icon">⛵</div>
                <span class="tag">${escapeHtml(company?.name ?? '')}</span>
              </div>
              <h2>${escapeHtml(boat.name)}</h2>
              <p class="route">${escapeHtml(boat.origin)} <span>→</span> ${escapeHtml(boat.destination)}</p>
              <p class="muted">Saída às ${boat.departure} · ${free} assentos livres</p>
              <button class="primary" data-boat="${boat.id}">Selecionar</button>
            </article>`
        }).join('')}
      </div>
    </section>`
}

function seatsView(): string {
  const boat = boats.find((b) => b.id === state.boatId)
  if (!boat) return boatsView()
  const mine = state.reservations.filter((r) => r.userId === state.user?.email)
  const labels = 'ABCDEFGHIJ'.split('')
  const taken = new Set(boat.occupied)

  return `
    <section class="page">
      <button class="back" data-action="back">← Voltar aos barcos</button>
      <div class="page-head">
        <div>
          <h1>Escolha seu assento</h1>
          <p class="muted">${escapeHtml(boat.name)} · ${escapeHtml(boat.origin)} → ${escapeHtml(boat.destination)}</p>
        </div>
        <div class="legend">
          <span><i class="dot free"></i> Disponível</span>
          <span><i class="dot occupied"></i> Ocupado</span>
          <span><i class="dot mine"></i> Seu assento</span>
        </div>
      </div>
      ${state.message ? `<p class="msg ${state.message.includes('Reserva') ? 'success' : 'error'}">${escapeHtml(state.message)}</p>` : ''}
      <div class="card seat-card">
        <div class="boat-front">Proa ⛵</div>
        <div class="seat-grid" style="grid-template-columns: repeat(${boat.seatsPerRow}, 52px)">
          ${Array.from({ length: boat.rows }, (_, row) =>
            Array.from({ length: boat.seatsPerRow }, (_, col) => {
              const seat = `${row + 1}${labels[col]}`
              const isMine = mine.some((r) => r.boatId === boat.id && r.seat === seat)
              const isTaken = taken.has(seat) || state.reservations.some((r) => r.boatId === boat.id && r.seat === seat)
              const cls = isMine ? 'mine' : isTaken ? 'occupied' : 'free'
              return `<button class="seat ${cls}" data-seat="${seat}" ${isTaken || isMine ? 'disabled' : ''} title="${seat}">${seat}</button>`
            }).join('')
          ).join('')}
        </div>
        <div class="boat-back">Popa</div>
      </div>
      <p class="muted center">Clique em um assento <b>verde</b> para reservar. Assentos <b>vermelhos</b> estão indisponíveis.</p>
      ${mine.length ? `<div class="card my-reservations"><h3>Suas reservas neste barco</h3>${mine.filter((r) => r.boatId === boat.id).map((r) => `<p>Assento <b>${r.seat}</b> · ${escapeHtml(companyName(r.companyId))}</p>`).join('') || '<p class="muted">Nenhuma ainda.</p>'}</div>` : ''}
    </section>`
}

function dashboardView(): string {
  const totals = companies.map((company) => {
    const count = state.reservations.filter((r) => r.companyId === company.id).length
    return { ...company, count }
  })
  const max = Math.max(1, ...totals.map((t) => t.count))
  const total = state.reservations.length

  return `
    <section class="page">
      <div class="page-head"><div><h1>Dashboard de vendas</h1><p class="muted">Reservas vendidas por empresa.</p></div></div>
      <div class="stats">
        <div class="card stat"><span>Total de reservas</span><strong>${total}</strong></div>
        <div class="card stat"><span>Empresas</span><strong>${companies.length}</strong></div>
        <div class="card stat"><span>Barcos</span><strong>${boats.length}</strong></div>
      </div>
      <div class="card chart-card">
        <h2>Vendas por empresa</h2>
        ${totals.map((t) => `
          <div class="bar-row">
            <div class="bar-label">${escapeHtml(t.name)}</div>
            <div class="bar-track"><div class="bar-fill" style="width:${(t.count / max) * 100}%"></div></div>
            <div class="bar-value">${t.count}</div>
          </div>`).join('')}
      </div>
      <div class="card table-card">
        <h2>Últimas reservas</h2>
        ${total ? `
          <table>
            <thead><tr><th>Cliente</th><th>Barco</th><th>Assento</th><th>Empresa</th><th>Data</th></tr></thead>
            <tbody>${[...state.reservations].reverse().slice(0, 10).map((r) => `
              <tr>
                <td>${escapeHtml(nameFor(r.userId))}</td>
                <td>${escapeHtml(boats.find((b) => b.id === r.boatId)?.name ?? '')}</td>
                <td><b>${r.seat}</b></td>
                <td>${escapeHtml(companyName(r.companyId))}</td>
                <td>${new Date(r.createdAt).toLocaleString('pt-BR')}</td>
              </tr>`).join('')}</tbody>
          </table>` : '<p class="muted">Nenhuma reserva ainda.</p>'}
      </div>
    </section>`
}

function nameFor(email: string): string {
  return users.find((u) => u.email === email)?.name ?? email
}

function soldByBoat(boatId: string): number {
  return state.reservations.filter((r) => r.boatId === boatId).length
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function go(view: View) {
  state.view = view
  state.message = ''
  render()
}

function bind() {
  app.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => go(btn.dataset.nav as View))
  })

  app.querySelector<HTMLButtonElement>('[data-action="logout"]')?.addEventListener('click', () => {
    state = { ...state, user: null, boatId: null, view: 'login', message: '' }
    render()
  })

  app.querySelector<HTMLButtonElement>('[data-action="back"]')?.addEventListener('click', () => go('boats'))

  app.querySelector<HTMLFormElement>('#login-form')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget as HTMLFormElement)
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const password = String(data.get('password') ?? '')
    const user = users.find((u) => u.email === email && u.password === password)
    if (!user) {
      state.message = 'E-mail ou senha inválidos.'
      render()
      return
    }
    state.user = { name: user.name, email: user.email }
    go('boats')
  })

  app.querySelectorAll<HTMLButtonElement>('[data-boat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.boatId = btn.dataset.boat!
      go('seats')
    })
  })

  app.querySelectorAll<HTMLButtonElement>('[data-seat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const boat = boats.find((b) => b.id === state.boatId)!
      const seat = btn.dataset.seat!
      const reservation: Reservation = {
        id: crypto.randomUUID(),
        userId: state.user!.email,
        boatId: boat.id,
        companyId: boat.companyId,
        seat,
        createdAt: new Date().toISOString(),
      }
      state.reservations.push(reservation)
      state.message = `Reserva confirmada: assento ${seat} em ${boat.name}.`
      render()
    })
  })
}

render()
