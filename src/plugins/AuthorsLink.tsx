import type { MouseEvent, ReactNode } from 'react'
import rehypeSlug from 'rehype-slug'

/** What goes before every name of the author's own, so none is taken for one of this UI's. The cleaning of HTML does the same. */
const PREFIX = 'user-content-'

/** Headings get the names GitHub gives them, which is what their author links to. */
export const nameHeadings: [typeof rehypeSlug, { prefix: string }] = [rehypeSlug, { prefix: PREFIX }]

/** Markdown encodes what a link has, and not always what it leads to. They differ in capitals too, as GitHub allows. */
function plain(name: string) {
  try {
    return decodeURIComponent(name).toLowerCase()
  } catch {
    // A % that encodes nothing.
    return name.toLowerCase()
  }
}

/** Scrolls to the heading or place in the same text that a link names, or to its start when it names none. */
function goTo(name: string, event: MouseEvent<HTMLElement>) {
  // That asks for a new tab or window, which opens the same page.
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  const text = event.currentTarget.closest<HTMLElement>('.readme')!
  const wanted = plain(PREFIX + name)
  const place =
    (name &&
      [...text.querySelectorAll<HTMLElement>('[id], [name]')].find((each) =>
        [each.id, each.getAttribute('name')].some((own) => own && plain(own) === wanted)
      )) ||
    text
  for (let around = place.closest('details'); around; around = around.parentElement!.closest('details'))
    around.open = true
  // The Tab key goes on from there.
  if (!place.matches('[href], summary')) place.tabIndex = -1
  place.focus({ preventScroll: true })
  place.scrollIntoView()
}

/** A link in Markdown that a plugin's author wrote, inside a `.readme`. It never takes the page's place. */
export function AuthorsLink({
  href,
  children,
  ...named
}: {
  href?: string
  id?: string
  name?: string
  title?: string
  children?: ReactNode
}) {
  return href?.startsWith('#') ? (
    // What follows the # in this UI's own address is the page, so the link keeps that, and Back still leaves the page.
    <a {...named} href={location.hash || '#'} onClick={(event) => goTo(href.slice(1), event)}>
      {children}
    </a>
  ) : (
    <a {...named} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}
