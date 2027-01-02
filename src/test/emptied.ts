/*
 * A form tells a setting that is empty from one it doesn't have: only the second is filled in with its default. JSON has
 * no undefined, so the cases in test/contract/connection-settings.json write the first as null.
 */

type Values = Record<string, unknown>

/** What a case has, as the form holds it. */
export const filled = (values: Values): Values =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value ?? undefined]))

/** What the form holds, as a case has it. */
export const noted = (form: unknown): Values =>
  Object.fromEntries(Object.entries(form as Values).map(([name, value]) => [name, value ?? null]))
