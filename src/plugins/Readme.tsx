import { memo, useMemo, type ComponentProps } from 'react'
import Markdown, { type Components, type ExtraProps } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { AuthorsLink, nameHeadings } from './AuthorsLink'

const REMARK = [remarkGfm]
const REHYPE = [rehypeRaw, rehypeSanitize, nameHeadings]

type Element = NonNullable<ExtraProps['node']>

const firstHeadingIn = ({ children }: Pick<Element, 'children'>): Element | undefined => {
  for (const child of children) {
    if (child.type !== 'element') continue
    const heading = /^h[1-6]$/.test(child.tagName) ? child : firstHeadingIn(child)
    if (heading) return heading
  }
}

/** The page already says the name, so only the title's place stays, for links to it. Below another heading, one is no title. */
const hideTitle = () => (readme: Pick<Element, 'children'>) => {
  const title = firstHeadingIn(readme)
  if (title?.tagName === 'h1')
    Object.assign(title, { tagName: 'span', properties: { id: title.properties.id }, children: [] })
}
const WITHOUT_TITLE = [...REHYPE, hideTitle]

/** Written by the plugin's author, so it is cleaned of anything that could run or restyle the page. */
function Readme({ text, website, keepsTitles }: { text: string; website?: string; keepsTitles?: boolean }) {
  // New components on every render would take each link and picture off the page and put it back.
  const components = useMemo((): Components => {
    const resolve = (url: string, isPicture: boolean) => {
      if (/^(https?:|mailto:|#)/.test(url)) return url
      const repository = /^https:\/\/github\.com\/([^/]+\/[^/#?]+)/.exec(website ?? '')?.[1]?.replace(/\.git$/, '')
      if (!repository) return undefined
      const base = isPicture
        ? `https://raw.githubusercontent.com/${repository}/HEAD/`
        : `https://github.com/${repository}/blob/HEAD/`
      return new URL(url.replace(/^\//, ''), base).href
    }
    return {
      // The page's own title is the only one of its level.
      h1: 'h2',
      a: ({ href, children, ...named }: ComponentProps<typeof AuthorsLink>) => (
        <AuthorsLink id={named.id} name={named.name} title={named.title} href={href && resolve(href, false)}>
          {children}
        </AuthorsLink>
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
  }, [website])
  return (
    <div className="readme max-w-prose px-1 leading-relaxed break-words">
      <Markdown remarkPlugins={REMARK} rehypePlugins={keepsTitles ? REHYPE : WITHOUT_TITLE} components={components}>
        {text}
      </Markdown>
    </div>
  )
}

// The page around it draws again whenever the server reports anything about the plugin.
export default memo(Readme)
