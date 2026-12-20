import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Card } from '@/components/Card'
import { queries } from '@/server/queries'
import type { Plugin } from '@/server/types'

/**
 * A settings screen the plugin brings itself. It runs in a frame with the Bootstrap styles it expects, so they
 * can't leak into this UI. The frame is on the same site, so it separates styles and scripts but is not a security boundary.
 */
export function CustomPanel({ plugin }: { plugin: Plugin }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const client = useQueryClient()
  const [height, setHeight] = useState(320)
  const look = document.documentElement.dataset.theme

  useEffect(() => {
    const onMessage = (event: MessageEvent<{ type?: string; height?: number }>) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data.type === 'height' && event.data.height) setHeight(event.data.height)
      if (event.data.type === 'saved') void client.invalidateQueries({ queryKey: queries.plugins.queryKey })
    }
    addEventListener('message', onMessage)
    return () => removeEventListener('message', onMessage)
  }, [client])

  return (
    <Card>
      <iframe
        ref={frame}
        title={`${plugin.name} settings`}
        src={`./panel.html?plugin=${encodeURIComponent(plugin.id)}&package=${encodeURIComponent(plugin.packageName)}&theme=${look === 'light' ? 'light' : 'dark'}`}
        style={{ height }}
        className="block w-full"
      />
    </Card>
  )
}
