import { memo, useMemo, type ComponentProps, type MouseEvent } from 'react'
import Markdown, { type Components, type Options } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'

const REMARK = [remarkGfm]
/** What the cleaning puts before every name of the author's own, so none is taken for one of this UI's. */
const PREFIX = 'user-content-'
// Headings get the names GitHub gives them, which is what their author links to.
const REHYPE: Options['rehypePlugins'] = [rehypeRaw, rehypeSanitize, [rehypeSlug, { prefix: PREFIX }]]

/** Scrolls to the heading or place in the README that a link names, or to its start when it names none. */
function goTo(name: string, event: MouseEvent<HTMLElement>) {
  // That asks for a new tab or window, which opens the same page.
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  const readme = event.currentTarget.closest<HTMLElement>('.readme')!
  const wanted = (PREFIX + name).toLowerCase()
  const place =
    (name &&
      [...readme.querySelectorAll<HTMLElement>('[id], [name]')].find((each) =>
        [each.id, each.getAttribute('name')].some(
          // Markdown encodes what a link has, and not always what it leads to. Links differ in capitals too, as GitHub allows.
          (own) => own && [own, encodeURIComponent(own)].some((form) => form.toLowerCase() === wanted)
        )
      )) ||
    readme
  for (let around = place.closest('details'); around; around = around.parentElement!.closest('details'))
    around.open = true
  // The Tab key goes on from there.
  if (!place.matches('[href], summary')) place.tabIndex = -1
  place.focus({ preventScroll: true })
  place.scrollIntoView()
}

/** Written by the plugin's author, so it is cleaned of anything that could run or restyle the page. */
function Readme({ text, website, keepsTitles }: { text: string; website?: string; keepsTitles?: boolean }) {
  // New components on every render would take each link and picture off the page and put it back.
  const components = useMemo((): Components => {
    const resolve = (url: string, isPicture: boolean) => {
      if (/^(https?:|mailto:)/.test(url)) return url
      const repository = /^https:\/\/github\.com\/([^/]+\/[^/#?]+)/.exec(website ?? '')?.[1]?.replace(/\.git$/, '')
      if (!repository) return undefined
      const base = isPicture
        ? `https://raw.githubusercontent.com/${repository}/HEAD/`
        : `https://github.com/${repository}/blob/HEAD/`
      return new URL(url.replace(/^\//, ''), base).href
    }
    return {
      // The page already says the name, so only its place stays. Release notes use the same heading for other things.
      h1: keepsTitles ? 'h2' : ({ id }) => <span id={id} />,
      a: ({ href, id, name, children }: ComponentProps<'a'> & { name?: string }) =>
        href?.startsWith('#') ? (
          // What follows the # in this UI's own address is the page, so the link keeps that, and Back still leaves the page.
          <a {...{ id, name }} href={location.hash || '#'} onClick={(event) => goTo(href.slice(1), event)}>
            {children}
          </a>
        ) : (
          <a {...{ id, name }} href={href && resolve(href, false)} target="_blank" rel="noreferrer">
            {children}
          </a>
        ),
      img: ({ src = '', alt = '', id }) => (
        <img
          id={id}
          src={resolve(String(src), true)}
          alt={alt}
          loading="lazy"
          onError={(event) => event.currentTarget.remove()}
        />
      )
    }
  }, [website, keepsTitles])
  return (
    <div className="readme max-w-prose px-1 leading-relaxed break-words">
      <Markdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={components}>
        {text}
      </Markdown>
    </div>
  )
}

// The page around it draws again whenever the server reports anything about the plugin.
export default memo(Readme)
