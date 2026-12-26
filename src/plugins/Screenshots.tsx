import { useEffect, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { createWheelSteps } from '@/lib/wheel'

/** A strip of screenshots. Pressing one fills the screen with it. */
export function Screenshots({ name, urls }: { name: string; urls: string[] }) {
  const [broken, setBroken] = useState<string[]>([])
  const [opened, setOpened] = useState<string>()
  const working = urls.filter((url) => !broken.includes(url))
  if (!working.length) return null
  return (
    <>
      <div className="-mx-4 mt-6 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:-mx-8 md:scroll-px-8 md:px-8 @3xl:mx-0 @3xl:scroll-px-0 @3xl:rounded-xl @3xl:px-0">
        {working.map((url, i) => (
          <button
            key={url}
            type="button"
            onClick={() => setOpened(url)}
            className="flex-none cursor-zoom-in snap-start rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <img
              src={url}
              alt={`Screenshot ${i + 1} of ${name}`}
              onError={() => setBroken((list) => [...list, url])}
              className="h-56 w-auto max-w-none rounded-xl bg-muted @lg:h-72 @[88rem]:h-96"
            />
          </button>
        ))}
      </div>
      <Dialog.Root open={!!opened && working.includes(opened)} onOpenChange={(open) => !open && setOpened(undefined)}>
        <Dialog.Portal>
          <Dialog.Popup
            aria-label={`Screenshots of ${name}`}
            className="fixed inset-0 z-50 bg-black/95 text-white duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          >
            <Viewer name={name} urls={working} start={Math.max(0, working.indexOf(opened ?? ''))} />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

const ROUND =
  'absolute flex size-11 items-center justify-center rounded-full bg-white/15 outline-none hover:bg-white/25 focus-visible:ring-3 focus-visible:ring-white/60 [&_svg]:size-6'

/** One screenshot at a time. Swiping scrolls to the next, and so do a wheel, the arrow keys and buttons. */
function Viewer({ name, urls, start }: { name: string; urls: string[]; start: number }) {
  const strip = useRef<HTMLDivElement>(null)
  // `start` goes back to the first one while the viewer fades out.
  const [first] = useState(start)
  useEffect(() => {
    strip.current!.scrollTo({ left: first * strip.current!.clientWidth, behavior: 'instant' })
  }, [first])
  const turn = (by: number) => strip.current!.scrollBy({ left: by * strip.current!.clientWidth, behavior: 'smooth' })
  const [wheel] = useState(createWheelSteps)
  useEffect(() => wheel.stop, [wheel])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') turn(-1)
      if (event.key === 'ArrowRight') turn(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <>
      <div
        ref={strip}
        // The strip scrolls sideways by itself, as a wheel does with the shift key. Without it, a wheel only turns up and down.
        onWheel={({ ctrlKey, shiftKey, deltaX, deltaY, deltaMode }) => {
          if (ctrlKey || shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) return
          const by = wheel.step(deltaY, deltaMode)
          if (by) turn(by)
        }}
        className="flex size-full snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto"
      >
        {urls.map((url, i) => (
          <div
            key={url}
            className="flex size-full flex-none snap-center items-center justify-center p-3 pt-[calc(env(safe-area-inset-top)+4rem)] sm:px-20"
          >
            <img
              src={url}
              alt={`Screenshot ${i + 1} of ${name}`}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        ))}
      </div>
      <Dialog.Close aria-label="Close" className={`${ROUND} top-[calc(env(safe-area-inset-top)+0.75rem)] right-3`}>
        <X />
      </Dialog.Close>
      {urls.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous screenshot"
            onClick={() => turn(-1)}
            className={`${ROUND} top-1/2 left-3 max-sm:hidden`}
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            aria-label="Next screenshot"
            onClick={() => turn(1)}
            className={`${ROUND} top-1/2 right-3 max-sm:hidden`}
          >
            <ChevronRight />
          </button>
        </>
      )}
    </>
  )
}
