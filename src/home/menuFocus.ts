/**
 * Whether something other than this closing menu has focus. A tile's menu gives focus back only once it has faded out,
 * and by then a sheet it opened, or the next tile's menu, can have it. A list just opening in that sheet closes without
 * it, and the next tile's menu gives focus back to its own tile, even when it is closing too.
 */
export const isFocusTaken = (menu: Element | null) => {
  const focused = document.activeElement
  return !!focused && focused !== document.body && !menu?.contains(focused)
}
