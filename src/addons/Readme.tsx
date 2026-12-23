import { memo, useMemo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'

const REMARK = [remarkGfm]
const REHYPE = [rehypeRaw, rehypeSanitize]

/** Written by the add-on's author, so it is cleaned of anything that could run or restyle the page. */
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
      // The page already says the name. Release notes use the same heading for other things.
      h1: keepsTitles ? 'h2' : () => null,
      a: ({ href = '', children }) => (
        <a href={resolve(href, false)} target="_blank" rel="noreferrer">
          {children}
        </a>
      ),
      img: ({ src = '', alt = '' }) => (
        <img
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

// The page around it draws again whenever the server reports anything about the add-on.
export default memo(Readme)
