import { useNavigate } from 'react-router'
import { toast } from 'sonner'

interface Options {
  type?: 'success' | 'warning'
  description?: string
}

/** Shows a passing message about something that waits on a page. Touching any of it opens that page. */
export function useLeadingToast() {
  const navigate = useNavigate()
  return (to: string, words: string, { type = 'success', description }: Options = {}) => {
    // Saying it again before it has left is one message.
    const id = `${to} ${words}`
    toast[type](
      // Not a Link, since messages are drawn outside the router. Going through it still asks about unsaved changes.
      <a
        href={`#${to}`}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          toast.dismiss(id)
          void navigate(to)
        }}
        className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
      >
        {words}
      </a>,
      { id, description }
    )
  }
}
