import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn } from 'cn'

/** One value on a line, named for a screen reader by `label`. */
function Slider({ className, label, ...props }: SliderPrimitive.Root.Props<number> & { label: string }) {
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn('w-full', className)} {...props}>
      <SliderPrimitive.Control className="flex h-11 w-full cursor-pointer touch-none items-center px-3 select-none">
        <SliderPrimitive.Track className="h-1.5 w-full rounded-full bg-muted-foreground/35">
          <SliderPrimitive.Indicator className="rounded-full bg-primary" />
          <SliderPrimitive.Thumb
            getAriaLabel={() => label}
            className="size-6 rounded-full bg-primary outline-none has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
