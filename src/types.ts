export type Company = {
  id: string
  name: string
}

export type Boat = {
  id: string
  code: string
  name: string
  companyId: string
  origin: string
  destination: string
  departure: string
  rows: number
  seatsPerRow: number
  priceCents: number
  occupied: string[]
}

export type Profile = {
  id: string
  name: string
  email: string
  kind: 'cliente' | 'admin'
}

export type PaymentMethod = 'pix' | 'cartao_credito' | 'cartao_debito' | 'boleto'

export type PaymentStatus = 'pendente' | 'aprovado' | 'recusado' | 'reembolsado'

export type ReservationStatus = 'pendente' | 'confirmada' | 'cancelada' | 'concluida'

export type ReservationDetail = {
  id: string
  userId: string
  userName: string
  userEmail: string
  boatId: string
  boatName: string
  companyId: string
  companyName: string
  origin: string
  destination: string
  departure: string
  travelDate: string
  seat: string
  status: ReservationStatus
  priceCents: number
  createdAt: string
  paymentMethod: PaymentMethod | null
  paymentStatus: PaymentStatus | null
}

export type HistoryAction =
  | 'criada'
  | 'confirmada'
  | 'cancelada'
  | 'concluida'
  | 'alterada'
  | 'excluida'

export type HistoryEntry = {
  id: string
  reservationId: string | null
  action: HistoryAction
  fromStatus: ReservationStatus | null
  toStatus: ReservationStatus | null
  createdAt: string
}

export type CompanySales = {
  companyId: string
  companyName: string
  totalReservations: number
  revenueCents: number
}

export type View =
  | 'login'
  | 'register'
  | 'boats'
  | 'seats'
  | 'cart'
  | 'checkout'
  | 'confirmation'
  | 'reservations'
  | 'dashboard'
