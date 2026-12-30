// @vitest-environment jsdom
import { expect, it } from 'vitest'
import type { RouteObject } from 'react-router'
import { TITLES } from '../../test/titles'
import { router } from './App'

/** Every address that shows a page, as the router has it. */
const addresses = (routes: RouteObject[], above = ''): string[] =>
  routes.flatMap((route) => {
    const path = [above, route.path].filter(Boolean).join('/')
    if (route.children) return addresses(route.children, path)
    // Anything else leads to Home.
    return route.path === '*' ? [] : [path]
  })

it('says what the tab is called at every address', () => {
  expect(Object.keys(TITLES).sort()).toEqual(addresses(router.routes).sort())
})
