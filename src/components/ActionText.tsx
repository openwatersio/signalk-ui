import type { ReactNode } from 'react'

/** Text in a card with the button it is about: beside it, or under it at the same end where there isn't room. */
export const ActionText = ({ title, action, children }: { title?: string; action: ReactNode; children: ReactNode }) => (
  <div className="@container">
    <div className="flex flex-col gap-3 px-4 py-3 @lg:flex-row @lg:items-center @lg:gap-4">
      <div className="min-w-0 flex-1">
        {title && <p className="leading-snug font-medium">{title}</p>}
        <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{children}</p>
      </div>
      <div className="flex-none self-end @lg:self-auto">{action}</div>
    </div>
  </div>
)
