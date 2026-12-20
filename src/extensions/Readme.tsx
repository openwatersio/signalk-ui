import Markdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'

/** Written by the extension's author, so it is cleaned of anything that could run or restyle the page. */
export default function Readme({ text, website }: { text: string; website?: string }) {
  const resolve = (url: string, isPicture: boolean) => {
    if (/^(https?:|mailto:|#)/.test(url)) return url
    const repository = /^https:\/\/github\.com\/([^/]+\/[^/#?]+)/.exec(website ?? '')?.[1]?.replace(/\.git$/, '')
    if (!repository) return undefined
    const base = isPicture
      ? `https://raw.githubusercontent.com/${repository}/HEAD/`
      : `https://github.com/${repository}/blob/HEAD/`
    return new URL(url.replace(/^\//, ''), base).href
  }
  return (
    <div className="readme max-w-prose px-1 leading-relaxed break-words">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        components={{
          // The page already says the name.
          h1: () => null,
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
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
