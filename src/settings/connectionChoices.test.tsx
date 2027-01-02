import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it } from 'vitest'
import contract from '../../test/contract/connection-settings.json'
import type { Connection } from '@/server/types'
import { filled, noted } from '@/test/emptied'
import { choose, connectionSchema } from './connections'
import kinds from './connection-kinds.json'
import SettingsForm from './SettingsForm'

const TITLES = { type: kinds.common.type.title, kind: kinds.common.kind.title }

interface Case {
  name: string
  connection?: Connection
  values: Record<string, unknown>
  change: { type?: string; kind?: string }
  expected: Record<string, unknown>
}

it.each(contract.choose as Case[])('$name', async ({ connection, values, change, expected }) => {
  const schema = connectionSchema([], connection)
  let form: unknown
  const page = (
    <SettingsForm
      schema={schema}
      configuration={filled(values)}
      isSaving={false}
      isFirstTime={false}
      onSave={() => {}}
      adjust={choose}
      above={(data) => {
        form = data
        return null
      }}
    />
  )
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: page }])} />)
  // What a case starts from is complete, so the form fills in nothing more.
  expect(noted(form)).toEqual(values)
  const [[menu, choice]] = Object.entries(change) as [[keyof typeof TITLES, string]]
  const type = change.type ?? String(values.type)
  const { title } = (
    menu === 'kind'
      ? (kinds.types as unknown as Record<string, { kinds: Record<string, { title: string }> }>)[type]!.kinds
      : { ...kinds.types, [kinds.playback.type]: kinds.playback }
  )[choice as never] as { title: string }
  const user = userEvent.setup()
  await user.click(screen.getByRole('combobox', { name: TITLES[menu] }))
  await user.click(await screen.findByRole('option', { name: title }))
  expect(noted(form)).toEqual(expected)
})
