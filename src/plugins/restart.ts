import { SERVER_PACKAGE, type Plugin } from './model'

/* What plugins and Signal K itself still need a restart for. */

export const isBusy = ({ change }: Plugin) => change?.step === 'working' || change?.step === 'waiting'
const isDone = ({ change }: Plugin) => change?.step === 'done'

/** What a restart would finish. A restart would cut off a change on its way, so there is nothing until all of them are over. */
export const waitingForRestart = (plugins: readonly Plugin[]): { name: string }[] | undefined =>
  plugins.some(isBusy)
    ? undefined
    : plugins.filter(isDone).map(({ id, name }) => ({ name: id === SERVER_PACKAGE ? 'Signal K' : name }))

const MOST_NAMES = 4

/** The names to say, and how many are left out of a long list. */
export const shortList = <T>(names: readonly T[]) =>
  names.length > MOST_NAMES
    ? { shown: names.slice(0, MOST_NAMES - 1), more: names.length - MOST_NAMES + 1 }
    : { shown: names, more: 0 }
