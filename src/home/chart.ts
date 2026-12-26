import { byLastUsed } from './layout'
import type { App } from './model'

/**
 * The apps that are a chart to steer by, with the one that comes with Signal K first. Signal K's own category for
 * chart plotters can't tell, since apps that manage charts and symbols are in it too.
 */
const CHART_APPS = ['@signalk/freeboard-sk', 'signalk-binnacle', 'caveman-chartplotter']

/** The chart app opened last, or the first there is when none has been. */
export const chartFor = (apps: App[], lastUsed?: Record<string, number>): App | undefined =>
  byLastUsed(
    CHART_APPS.flatMap((id) => apps.find((app) => app.id === id) ?? []),
    lastUsed
  )[0]
