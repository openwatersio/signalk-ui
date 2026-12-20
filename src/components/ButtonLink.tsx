import type { ComponentProps } from 'react'
import { cn } from 'cn'
import type { VariantProps } from 'class-variance-authority'
import { Link } from 'react-router'
import { buttonVariants } from '@/components/ui/button'

type Look = VariantProps<typeof buttonVariants>
type ButtonLinkProps = Look & (ComponentProps<typeof Link> | (ComponentProps<'a'> & { href: string }))

/** A link that looks like a button. Use `to` inside this UI and `href` for anything else. `Button` would announce it as a button. */
export function ButtonLink({ variant, size, className, children, ...props }: ButtonLinkProps) {
  const look = cn(buttonVariants({ variant, size }), className)
  if ('to' in props)
    return (
      <Link className={look} {...props}>
        {children}
      </Link>
    )
  return (
    <a className={look} {...props}>
      {children}
    </a>
  )
}
