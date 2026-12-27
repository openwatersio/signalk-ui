import { useEffect, useRef } from 'react'

/** What the tab says where no page has a name of its own, as index.html has it. */
export const APP_NAME = 'Signal K'

/** A tab's title: the page's name first, so history, tabs and bookmarks tell pages apart. */
export function titleOf(name?: string) {
  // A name can come from what Signal K has stored, which may be anything.
  if (typeof name !== 'string' || !name) return APP_NAME
  // "Sign in to Signal K" already says it.
  return name === APP_NAME || name.endsWith(` ${APP_NAME}`) ? name : `${name} · ${APP_NAME}`
}

/**
 * The name of a page that many things each have one of, such as a plugin's versions: its heading, then whose it is, so
 * history tells one plugin's from another's. Until that is known it is the heading alone.
 */
export const nameUnder = (heading: string, of?: string) => (of ? `${heading} · ${of}` : heading)

// Everything on screen that names the tab, the latest last. A sign-in page can cover a page that stays where it was.
const shown: { name?: string }[] = []
const show = () => {
  document.title = titleOf(shown.findLast((each) => each.name)?.name)
}

/**
 * Names the page in the browser's tab, history and bookmarks, for as long as the page is shown. The frames every page is
 * drawn in call it with their heading, so only a page with no frame calls it itself.
 */
export function useTitle(name?: string) {
  const own = useRef<{ name?: string }>({})
  useEffect(() => {
    const entry = own.current
    shown.push(entry)
    return () => {
      shown.splice(shown.indexOf(entry), 1)
      show()
    }
  }, [])
  useEffect(() => {
    own.current.name = name
    show()
  }, [name])
}
