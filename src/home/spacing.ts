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
 * A line around something that touches what is beside it. It reaches one pixel up and to the left, onto the neighbor's
 * own, so there is a single line between two.
 */
export const LINES =
  "in-data-[spacing=none]:after:pointer-events-none in-data-[spacing=none]:after:absolute in-data-[spacing=none]:after:-top-px in-data-[spacing=none]:after:right-0 in-data-[spacing=none]:after:bottom-0 in-data-[spacing=none]:after:-left-px in-data-[spacing=none]:after:border in-data-[spacing=none]:after:border-border in-data-[spacing=none]:after:content-['']"

/** Half the space between two things, which each has on every side. The edge of the page has the other half. */
export const AROUND_EACH = 'p-1 in-data-[spacing=none]:p-0 in-data-[spacing=loose]:p-2'

/** The button that removes a widget or a pane, at its corner: over it where there is room, and inside it without. */
export const AT_CORNER = '-top-1 -left-1 in-data-[spacing=none]:top-1 in-data-[spacing=none]:left-1'
