import { test as base, type BrowserContext } from './server'

export * from './server'

// The smallest JPEG there is.
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=',
  'base64'
)

/** Answers for Home's background photos, which the test server would otherwise fetch from Pexels. */
export const stubPhotos = (context: BrowserContext) =>
  context.route('**/signalk-ui/backgrounds/*.jpg', (route) => route.fulfill({ contentType: 'image/jpeg', body: JPEG }))

/** `test` on the worker's own server, with the background photos answered for in every page it opens. */
export const test = base.extend<{ photos: void }>({
  // A request that is still being answered as the test ends would otherwise fail it.
  page: async ({ page }, runTest) => {
    await runTest(page)
    if (!page.isClosed()) await page.unrouteAll({ behavior: 'ignoreErrors' })
  },
  photos: [
    async ({ context }, use) => {
      await stubPhotos(context)
      if (process.env.EXTRA_TRY?.includes('catalog'))
        await context.route('**/skServer/appstore/available/', (route) =>
          route.fulfill({ json: { available: [], installed: [], updates: [], installing: [], categories: [], storeAvailable: true, canUpdateServer: false, isInDocker: false } })
        )
      if (process.env.EXTRA_TRY?.includes('blur'))
        await context.addInitScript(() =>
          addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style')
            style.textContent = '*,*::before,*::after{backdrop-filter:none!important}'
            document.head.append(style)
          })
        )
      await use()
    },
    { auto: true }
  ]
})
