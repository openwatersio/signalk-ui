import fs from 'node:fs'
import { expect, test } from '../fixtures'
import { SERVER_URL } from '../ports'
import { SETTINGS } from '../signalk'

test('the server opens this UI, and saving its settings doesn’t keep that for after an uninstall', async ({ page }) => {
  const opens = async () => (await page.request.get(`${SERVER_URL}/`, { maxRedirects: 0 })).headers()['location']
  const configure = (landingPage: boolean) =>
    page.request.post('/skServer/plugins/signalk-ui/config', {
      data: { enabled: true, configuration: { landingPage } }
    })
  await expect.poll(opens).toBe('/ui/')

  const { interfaces } = await (await page.request.get('/skServer/settings')).json()
  expect(await page.request.put('/skServer/settings', { data: { options: {}, interfaces } })).toBeOK()
  expect(JSON.parse(fs.readFileSync(SETTINGS, 'utf8'))).not.toHaveProperty('landingPage')
  expect(await opens()).toBe('/ui/')

  try {
    expect(await configure(false)).toBeOK()
    await expect.poll(opens).toBe('/admin/')
  } finally {
    expect(await configure(true)).toBeOK()
  }
  await expect.poll(opens).toBe('/ui/')
})
