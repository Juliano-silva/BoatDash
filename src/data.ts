import type { Boat, Company } from './types'

export const companies: Company[] = [
  { id: 'atlantica', name: 'Atlântica Navegação' },
  { id: 'azulmar', name: 'Azul Marinho Turismo' },
  { id: 'horizonte', name: 'Horizonte Cruzeiros' },
]

export const boats: Boat[] = [
  {
    id: 'b1',
    name: 'Mar Azul',
    companyId: 'atlantica',
    origin: 'Santos',
    destination: 'Rio de Janeiro',
    departure: '08:30',
    rows: 8,
    seatsPerRow: 4,
    occupied: ['1A', '2B', '3C', '3D', '5A', '6B', '7D'],
  },
  {
    id: 'b2',
    name: 'Vento Sul',
    companyId: 'azulmar',
    origin: 'Rio de Janeiro',
    destination: 'Ilhabela',
    departure: '10:15',
    rows: 6,
    seatsPerRow: 4,
    occupied: ['1B', '2A', '2C', '4D', '5B'],
  },
  {
    id: 'b3',
    name: 'Estrela do Mar',
    companyId: 'horizonte',
    origin: 'Belém',
    destination: 'Manaus',
    departure: '14:00',
    rows: 10,
    seatsPerRow: 4,
    occupied: ['1A', '1D', '2B', '4A', '4C', '6B', '8D', '9A'],
  },
]

export const users = [
  { name: 'Ana Silva', email: 'ana@teste.com', password: '123456' },
  { name: 'João Lima', email: 'joao@teste.com', password: '123456' },
]

export function companyName(id: string): string {
  return companies.find((company) => company.id === id)?.name ?? 'Desconhecida'
}
