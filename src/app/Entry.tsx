import { useId, type ComponentProps, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Logo } from './Logo'
import { useTitle } from './title'

/** The pages someone sees before they are let in: a title, and what to do about it. */
export function Entry({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return (
    <main className="grid min-h-full place-items-center px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-8">
      <div className="w-full max-w-sm">
        <Logo className="mx-auto h-16" />
        <h1 className="mt-4 mb-6 text-center text-[26px] font-bold tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  )
}

export function EntryField({
  label,
  description,
  ...input
}: { label: string; description?: string } & ComponentProps<typeof Input>) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {description && (
        <p id={`${id}-about`} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      <Input id={id} aria-describedby={description && `${id}-about`} required {...input} />
    </div>
  )
}

export const Username = (props: ComponentProps<typeof Input>) => (
  <EntryField
    label="Username"
    name="username"
    autoComplete="username"
    autoCapitalize="none"
    autoCorrect="off"
    {...props}
  />
)
