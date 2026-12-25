import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { routesIn } from './routes.mjs'

const routes = (text) => [
  ...routesIn(`const router = createHashRouter([${text}])\nconst other = { path: 'no', element: 1 }`)
]

describe('routesIn', () => {
  it('joins a page to what it sits in', () => {
    expect(
      routes(`{ element: <Shell />, children: [
        { index: true, element: <Home /> },
        { path: 'data', children: [{ index: true, element: <Data /> }, { path: '*', element: <Data /> }] },
        { path: '*', element: <Navigate to="/" replace /> }
      ] }, { path: "sign-in", element: <SignIn /> }`)
    ).toEqual(['/', 'data', 'data/*', 'sign-in'])
  })

  it('finds a page written over several lines, with braces in what it shows', () => {
    expect(routes(`{\n  path: 'logbook',\n  element: <Logbook style={{ color: 'red' }} />\n}`)).toEqual(['logbook'])
  })

  it('passes over comments', () => {
    expect(routes(`// { path: 'old', element: <Old /> }\n{ path: 'new', element: <New /> }`)).toEqual(['new'])
  })

  it.each([
    `{ path: ADDRESS, element: <A /> }`,
    '{ path: `a/${b}`, element: <A /> }',
    `...more`,
    ``,
    `{ path: 'a', element: <p>Can't</p> }, { path: 'b', element: <B /> }`
  ])('refuses what it can’t read: %s', (text) => expect(() => routes(text)).toThrow())

  it('reads this app’s routes', () => {
    const found = routesIn(readFileSync('src/app/App.tsx', 'utf8'))
    expect([...found]).toEqual(
      expect.arrayContaining(['/', 'apps/:id', 'plugins/:id/log', 'data/*', 'settings/history'])
    )
  })
})
