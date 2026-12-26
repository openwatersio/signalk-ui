import { useEffect } from 'react'

/** What the tab says where no page has a name of its own, as index.html has it. */
export const APP_NAME = 'Signal K'

/** A tab's title: the page's name first, so history, tabs and bookmarks tell pages apart. */
export const titleOf = (name?: string) =>
  name && !name.includes(APP_NAME) ? `${name} · ${APP_NAME}` : name || APP_NAME

/**
 * Names the page in the browser's tab, history and bookmarks, for as long as the page is shown. The frames every page is
 * drawn in call it with their heading, so only a page with no frame calls it itself.
 */
export function useTitle(name?: string) {
  useEffect(() => {
    document.title = titleOf(name)
    return () => {
      document.title = APP_NAME
    }
  }, [name])
}
