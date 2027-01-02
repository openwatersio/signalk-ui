import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import Readme from './Readme'

it('keeps its pictures on the page when the page around it draws again', () => {
  const text = '![Chart](docs/chart.png)\n\n[More](docs/more.md)'
  const website = 'https://github.com/someone/thing'
  const Around = ({ tick }: { tick: number }) => (
    <div data-tick={tick}>
      <Readme text={text} website={website} />
    </div>
  )
  const { rerender } = render(<Around tick={1} />)
  const picture = screen.getByRole('img', { name: 'Chart' })
  expect(picture.getAttribute('src')).toBe('https://raw.githubusercontent.com/someone/thing/HEAD/docs/chart.png')
  rerender(<Around tick={2} />)
  expect(screen.getByRole('img', { name: 'Chart' })).toBe(picture)
})

it('keeps them when only the text changes', () => {
  const { rerender } = render(<Readme text={'![Chart](https://example.com/a.png)'} />)
  const picture = screen.getByRole('img', { name: 'Chart' })
  rerender(<Readme text={'![Chart](https://example.com/a.png)\n\nMore.'} />)
  expect(screen.getByRole('img', { name: 'Chart' })).toBe(picture)
})
