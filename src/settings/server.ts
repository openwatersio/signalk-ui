import type { RJSFSchema } from '@rjsf/utils'
import type { ServerSettings } from '@/server/types'
import { asFile, type FormFile, lossesOf, schemaFor, toForm, toServer } from './binding'
import dataLogsFile from './forms/data-logs.json'
import featuresFile from './forms/features.json'
import networkFile from './forms/network.json'

/*
 * The server keeps its settings in one list. Each page has the ones people look for on it, in a file in `forms`. The
 * server merges what it's sent into what it has, so a page sends only its own. It needs `options` even when none of
 * them are.
 */

type Form = Record<string, unknown>

/** One page's part of the server's settings. */
export interface ServerForm {
  file: FormFile
  schema: (settings: ServerSettings) => RJSFSchema
  toForm: (settings: ServerSettings) => Form
  /** With the settings the form was made from, which say what it shows and what was there before. */
  toServer: (form: Form, settings: ServerSettings) => Partial<ServerSettings>
}

const formOf = (file: FormFile): ServerForm => ({
  file,
  schema: (settings) => schemaFor(file, settings),
  toForm: (settings) => toForm(file, settings),
  toServer: (form, settings): Partial<ServerSettings> => toServer(file, settings, form)
})

export const network = formOf(asFile(networkFile))
export const dataLogs = formOf(asFile(dataLogsFile))
export const features = formOf(asFile(featuresFile))

const flat = (form: Form): Record<string, boolean> => Object.assign({}, ...Object.values(form))

/** What someone should know before turning features off, and how to get this UI back if it goes. */
export function lossesFrom(settings: ServerSettings, form: Form) {
  const { interfaces = {} } = settings
  const next = flat(form)
  const losses = lossesOf(features.file, settings, form)
  const isGoing = (name: string) => !!interfaces[name] && !next[name]
  const wayBack =
    !next.plugins && !next.webapps && (isGoing('plugins') || isGoing('webapps'))
      ? 'Neither this interface nor the standard admin UI will open after a restart. The only way back is to edit settings.json on the computer Signal K runs on.'
      : isGoing('plugins')
        ? 'This interface won’t open after a restart. To get it back, enable Plugins in the standard admin UI, at /admin/.'
        : isGoing('webapps')
          ? 'This interface still opens, so you can enable Web apps again here.'
          : undefined
  return { losses, wayBack }
}

/* Settings that apply one at a time, on pages that aren't forms */

export const ACCESS_LOGGING = {
  name: 'accessLogging',
  title: 'Log each request',
  line: 'From every page and app'
}
export const COURSE_API_ONLY = {
  name: 'apiOnly',
  title: 'Ignore courses from instruments',
  line: 'Only apps can set one, not a chart plotter'
}

/** So search finds it on its page. */
export const singleSchema = ({ name, title, line }: typeof ACCESS_LOGGING): RJSFSchema => ({
  type: 'object',
  properties: { [name]: { type: 'boolean', title, description: line } }
})
