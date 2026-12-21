import { useLayoutEffect, useRef } from 'react'
import { Card } from '@/components/Card'
import { Message } from '@/components/Message'
import { plainText } from '@/extensions/log'
import type { LogLine } from '@/server/types'

/** Lines from the server log, following the newest. */
export function LogLines({ lines, className }: { lines: readonly LogLine[]; className?: string }) {
  const list = useFollow(lines)
  return (
    <Card className={className}>
      {lines.length ? (
        <ol ref={list} className="max-h-[60dvh] min-h-40 overflow-auto p-4 font-mono text-[13px] leading-relaxed">
          {lines.map((line, i) => (
            <li key={i} className={`break-words whitespace-pre-wrap ${line.isError ? 'text-destructive' : ''}`}>
              <span className="mr-3 text-muted-foreground">{line.ts}</span>
              {plainText(line.row)}
            </li>
          ))}
        </ol>
      ) : (
        <Message title="Nothing logged lately">New messages appear here as they happen.</Message>
      )}
    </Card>
  )
}

/** Keeps the newest line in view, unless you have scrolled up to read. */
function useFollow(lines: readonly unknown[]) {
  const list = useRef<HTMLOListElement>(null)
  const isAtEnd = useRef(true)
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    if (isAtEnd.current) element.scrollTop = element.scrollHeight
    const remember = () => (isAtEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
  }, [lines])
  return list
}
