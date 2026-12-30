import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/saved/dashboards.json'
import { typeOf } from '@/widgets/catalog'
import { sizeOf } from '@/widgets/slots'
import { framesOn, pagesFor, readSaved, shownOn } from './layout'
import { buildApps } from './model'

type Thing = { app: string } | { widget: string; size: string }

describe('what a phone shows of saved dashboards', () => {
  it.each(contract.phone)('$name', ({ installed, own, boat, expected }) => {
    const found = buildApps(installed.map((name) => ({ name })))
    const pages = pagesFor(found, readSaved(own), readSaved(boat))
    // As one list, the way the phone apps show it, which has each app once and an app frame as its app.
    const apps = new Set<string>()
    const once = (id: string): Thing[] => {
      if (apps.has(id) || !found.some((app) => app.id === id)) return []
      apps.add(id)
      return [{ app: id }]
    }
    const shown = pages.flatMap((page, on) => {
      const beside = shownOn(pages, found, on)
      const frames = framesOn(pages, on)
      return page.items.flatMap((item): Thing[] => {
        const frame = frames.find((each) => each === item)
        if (frame) return once(frame.app)
        return beside
          .filter((each) => each.item === item)
          .flatMap((each): Thing[] =>
            each.app ? once(each.app.id) : [{ widget: each.item.id, size: sizeOf(each.item, typeOf(each.item.widget)) }]
          )
      })
    })
    expect(shown).toEqual(expected)
  })
})
