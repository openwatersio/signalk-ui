import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'

interface PageProps {
  /** Leave out when the page has its own heading, such as an extension's. */
  title?: string
  /** Where Back goes when there is nothing to go back to, such as after opening a link. */
  back?: string
  actions?: ReactNode
  children: ReactNode
}

/** The frame of every page: spacing, title, Back and actions. Children can use container queries such as `@3xl:`. */
export function Page({ title, back, actions, children }: PageProps) {
  return (
    <div className="@container px-4 pb-8 md:px-8">
      <header className="flex min-h-11 items-center gap-3 pt-5 pb-4">
        {back && <BackButton to={back} />}
        {title && (
          <h1 className="min-w-0 px-1 text-[26px] leading-tight font-bold tracking-tight @2xl:text-3xl">{title}</h1>
        )}
        {actions && <div className="ml-auto flex flex-none items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  )
}

function BackButton({ to }: { to: string }) {
  const navigate = useNavigate()
  // The first page of a visit has the key "default".
  const isFirstPage = useLocation().key === 'default'
  return (
    <Button
      variant="raised"
      size="icon"
      aria-label="Back"
      onClick={() => void (isFirstPage ? navigate(to, { replace: true }) : navigate(-1))}
    >
      <ChevronLeft className="size-6" />
    </Button>
  )
}

export function Section({
  title,
  description,
  children
}: {
  title?: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mt-6">
      {title && <h2 className="mb-2 px-1 text-[17px] leading-6 font-semibold">{title}</h2>}
      {description && <div className="-mt-1 mb-3 px-1 text-sm text-muted-foreground">{description}</div>}
      {children}
    </section>
  )
}
