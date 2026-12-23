/** Every page's address in the routes a file gives createHashRouter. Routes written a way this can't read throw. */
export function routesIn(source) {
  const start = source.indexOf('createHashRouter(')
  if (start < 0) throw new Error('found no createHashRouter')
  const token =
    /\/\/.*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|[[\]{}]|\b(?:path|index|element|lazy|Component|children)\s*:|\.{3}/g
  token.lastIndex = start
  const routes = new Set()
  const open = []
  let brackets = 0
  let isPath = false
  for (const [text] of iterate(token, source)) {
    if (text.startsWith('//') || text.startsWith('/*')) continue
    const isText = /^['"`]/.test(text)
    if (isPath && (!isText || text.includes('${'))) throw new Error('a route’s path has to be plain text')
    // An apostrophe in what a page shows looks like the start of text, and would hide the routes after it.
    if (/^['"].*[{}]/.test(text)) throw new Error(`can’t read ${text}`)
    const route = open.at(-1)
    if (text === '...') throw new Error('a route can’t be spread in')
    if (text === '[') brackets++
    else if (text === ']' && --brackets === 0) {
      if (!routes.size) throw new Error('found no routes')
      return routes
    } else if (text === '{') open.push({ parent: route?.address ?? '', address: route?.address ?? '' })
    else if (text === '}') {
      open.pop()
      // A catch-all at the top only sends people Home.
      const isPage = route.isShown && !route.hasChildren && (route.isIndex || route.path)
      if (isPage && route.address !== '*') routes.add(route.address || '/')
    } else if (isPath) {
      route.path = text.slice(1, -1)
      route.address = [route.parent, route.path].filter(Boolean).join('/')
      isPath = false
    } else if (!isText) {
      if (text.startsWith('path')) {
        if (route.hasChildren) throw new Error('a route’s path has to come before its children')
        isPath = true
      } else if (text.startsWith('index')) route.isIndex = true
      else if (text.startsWith('children')) route.hasChildren = true
      else route.isShown = true
    }
  }
  throw new Error('the routes never end')
}

function* iterate(pattern, source) {
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) yield match
}
