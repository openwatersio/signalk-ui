import { afterEach, expect, it, vi } from 'vitest'
import { Tabs, type Standing } from './tabs'

const IN_VIEW: Standing = { wants: 3, canPlay: true, isVisible: true }
const opened: Tabs[] = []
const open = (standing: Standing) => {
  const tab = new Tabs(
    () => {},
    () => {}
  )
  opened.push(tab)
  tab.open()
  tab.stand(standing)
  return tab
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 50))

afterEach(() => {
  vi.restoreAllMocks()
  for (const tab of opened.splice(0)) tab.close()
})

it('has one of several sound, and another when it closes', async () => {
  const tabs = [open(IN_VIEW), open(IN_VIEW), open(IN_VIEW)]
  await settled()
  const first = tabs.filter((tab) => tab.isFirst())
  expect(first).toHaveLength(1)
  first[0]!.close()
  await settled()
  expect(tabs.filter((tab) => tab !== first[0] && tab.isFirst())).toHaveLength(1)
})

it('prefers one that can make sound, then the one in view, and skips one with nothing to play', async () => {
  const [blocked, hidden, idle] = [
    open({ ...IN_VIEW, canPlay: false }),
    open({ ...IN_VIEW, isVisible: false }),
    open({ ...IN_VIEW, wants: 0 })
  ]
  await settled()
  expect([blocked!.isFirst(), hidden!.isFirst()]).toEqual([false, true])
  expect(blocked!.canAnotherPlay()).toBe(true)
  idle!.stand(IN_VIEW)
  await settled()
  expect([blocked!.isFirst(), hidden!.isFirst(), idle!.isFirst()]).toEqual([false, false, true])
})

it('leaves an emergency to the tab that knows of it, and shares how long an alarm has sounded', async () => {
  const lost = open({ ...IN_VIEW, loudSince: 1000 })
  const hidden = open({ ...IN_VIEW, wants: 4, isVisible: false, loudSince: 2000 })
  await settled()
  expect([lost.isFirst(), hidden.isFirst()]).toEqual([false, true])
  expect(hidden.loudSince()).toBe(1000)
})

it('takes over from one that has gone silent', async () => {
  const [hidden] = [open({ ...IN_VIEW, isVisible: false }), open(IN_VIEW)]
  await settled()
  expect(hidden!.isFirst()).toBe(false)
  const later = performance.now() + 4000
  vi.spyOn(performance, 'now').mockReturnValue(later)
  expect(hidden!.isFirst()).toBe(true)
})

it('doesn’t count on a tab that has nothing to play for an alarm it can’t sound itself', async () => {
  const blocked = open({ ...IN_VIEW, wants: 0, canPlay: false })
  open({ ...IN_VIEW, wants: 0 })
  await settled()
  expect(blocked.canAnotherPlay()).toBe(true)
  blocked.stand({ ...IN_VIEW, canPlay: false })
  expect(blocked.canAnotherPlay()).toBe(false)
})
