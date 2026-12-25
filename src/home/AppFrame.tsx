import type { ComponentProps } from 'react'
import { cn } from 'cn'
import type { App } from './model'

// Everything a page can normally do, except replace this UI in the tab on its own, which would leave no way back.
// A link someone touches still can: App Dock refuses to be framed and offers one.
// The app stays on the same address as this UI, so it's signed in as the same person. This is not a security boundary.
const SANDBOX = [
  'allow-same-origin',
  'allow-scripts',
  'allow-forms',
  'allow-modals',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
  'allow-pointer-lock',
  'allow-orientation-lock',
  'allow-presentation',
  'allow-top-navigation-by-user-activation'
].join(' ')

/** An app's own page, running inside this one and filling whatever holds it. */
export function AppFrame({ app, className, ...props }: { app: App } & ComponentProps<'iframe'>) {
  return (
    <iframe
      src={app.open}
      title={app.name}
      sandbox={SANDBOX}
      allowFullScreen
      className={cn('block size-full border-0', className)}
      {...props}
    />
  )
}
