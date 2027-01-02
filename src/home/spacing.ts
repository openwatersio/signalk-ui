import type { LayoutPage } from './model'

/** How much space is around everything on a dashboard. */
export const SPACINGS = ['none', 'tight', 'loose'] as const
export type Spacing = (typeof SPACINGS)[number]

/** What a new dashboard is made with, which is saved with it. */
export const NEW_SPACING: Spacing = 'tight'

/** Loose where none is saved: versions 0.1 and 0.2 had more space, and save none. */
export const spacingOf = (page: LayoutPage | undefined): Spacing =>
  SPACINGS.find((each) => each === page?.spacing) ?? 'loose'

/**
 * The lines of something that touches what is beside it: on its right and bottom, and on the sides `data-sides` names,
 * which `openSides` in lines.ts finds. Those reach one pixel out, in line with the ones that neighbors draw.
 */
export const LINES = [
  "in-data-[spacing=none]:after:pointer-events-none in-data-[spacing=none]:after:absolute in-data-[spacing=none]:after:inset-0 in-data-[spacing=none]:after:content-['']",
  'in-data-[spacing=none]:after:border-(color:--line) in-data-[spacing=none]:after:border-r in-data-[spacing=none]:after:border-b',
  'in-data-[spacing=none]:data-[sides~=left]:after:-left-px in-data-[spacing=none]:data-[sides~=left]:after:border-l',
  'in-data-[spacing=none]:data-[sides~=top]:after:-top-px in-data-[spacing=none]:data-[sides~=top]:after:border-t'
].join(' ')

/** Half the space between two things, which each has on every side. The edge of the page has the other half. */
export const AROUND_EACH = 'p-1 in-data-[spacing=none]:p-0 in-data-[spacing=loose]:p-2'

/** The button that removes a widget or a pane, at its corner: over it where there is room, and inside it without. */
export const AT_CORNER = '-top-1 -left-1 in-data-[spacing=none]:top-1 in-data-[spacing=none]:left-1'
