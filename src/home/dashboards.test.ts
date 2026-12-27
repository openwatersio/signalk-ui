import { expect, it } from 'vitest'
import { dashboardPath, dashboardPlaces } from './dashboards'

it('gives each dashboard a place in the menu with an address of its own', () => {
  const pages = [
    { items: [] },
    { id: 'sail', name: 'Sailing', icon: 'wind', items: [] },
    { id: 'a b&c', items: [] },
    { name: 'Tanks', items: [] }
  ]
  expect(dashboardPlaces(pages)).toEqual([
    { id: 'home', name: 'Home', to: '/' },
    { id: 'sail', name: 'Sailing', icon: 'wind', to: '/?page=sail' },
    { id: 'a b&c', name: 'Dashboard 3', to: '/?page=a+b%26c' },
    { id: 'page-4', name: 'Tanks', to: '/?page=page-4' }
  ])
})

it('has a place to go when nothing at all was saved', () => {
  expect(dashboardPlaces([])).toEqual([{ id: 'home', name: 'Home', to: '/' }])
})

it('keeps the rest of the address', () => {
  const params = new URLSearchParams('sky=storm&page=sail')
  expect(dashboardPath('tanks', 1, params)).toBe('/?sky=storm&page=tanks')
  expect(dashboardPath('home', 0, params)).toBe('/?sky=storm')
})
