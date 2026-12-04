export type User = {
  name: string
  email: string
}

export type Company = {
  id: string
  name: string
}

export type Boat = {
  id: string
  name: string
  companyId: string
  origin: string
  destination: string
  departure: string
  rows: number
  seatsPerRow: number
  occupied: string[]
}

export type Reservation = {
  id: string
  userId: string
  boatId: string
  companyId: string
  seat: string
  createdAt: string
}

export type View = 'login' | 'boats' | 'seats' | 'dashboard'
