import type { ComponentProps, ReactNode } from 'react'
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

export function EntryField({ label, ...input }: { label: string } & ComponentProps<typeof Input>) {
  return (
    <label className="block space-y-1.5">
      <span className="font-medium">{label}</span>
      <Input required {...input} />
    </label>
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
