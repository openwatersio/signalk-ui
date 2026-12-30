import type { RJSFSchema } from '@rjsf/utils'
import type { Vessel } from '@/server/types'
import { asFile, explainFor, schemaFor, toForm as formOf, toServer as bodyOf } from './binding'
import boatFile from './forms/boat.json'

const file = asFile(boatFile)

/** The ship types are AIS's, from ITU-R M.1371: the ones a boat is likely to be, then the rest. */
export const boatSchema: RJSFSchema = schemaFor(file, {})

/** The server's values as the form expects them. */
export const toForm = (vessel: Vessel): Record<string, unknown> => formOf(file, vessel)

/**
 * What to send back. The server replaces the whole boat, so everything it had goes with the form's values, but an empty
 * number has to be left out: the server would save it as zero. The legacy GPS offsets go back even when empty, so the
 * server keeps them as they were.
 */
export const toServer = (form: Record<string, unknown>, vessel: Vessel = {}): Vessel =>
  bodyOf(file, vessel, form) as Vessel

/** Says what is wrong in words rather than as a rule. */
export const explainErrors = explainFor(file)
