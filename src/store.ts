import type { Reservation, User, View } from './types'

type State = {
  view: View
  user: User | null
  boatId: string | null
  reservations: Reservation[]
  message: string
}

const KEY = 'boat-booking-state'

const initialState: State = {
  view: 'login',
  user: null,
  boatId: null,
  reservations: [],
  message: '',
}

export function loadState(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...initialState }
    const saved = JSON.parse(raw) as Partial<State>
    return {
      ...initialState,
      ...saved,
      view: saved.user ? (saved.view ?? 'boats') : 'login',
    }
  } catch {
    return { ...initialState }
  }
}

export function saveState(state: State): void {
  localStorage.setItem(KEY, JSON.stringify(state))
}
