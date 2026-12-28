import { expect, type APIRequestContext } from '@playwright/test'

const HOME = '/signalk/v1/applicationData/global/signalk-ui/1.0.0/home'

/**
 * Gives the boat one dashboard. Without any saved, what the boat has reported by now says how many there are, and so
 * what a phone's bar has room for.
 */
export const haveOneDashboard = async (admin: APIRequestContext) => {
  const items = ['@signalk/freeboard-sk', '@mxtommy/kip'].map((id) => ({ type: 'app', id }))
  const saved = await admin.post(`${HOME}/pages`, { data: [{ items }] })
  expect(saved.ok()).toBe(true)
}

export const forgetDashboards = (admin: APIRequestContext) => admin.post(HOME, { data: {} })
