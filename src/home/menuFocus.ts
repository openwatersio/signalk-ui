/**
 * Whether something other than a closing menu has focus. A tile's menu gives focus back only once it has faded out, and
 * by then a sheet it opened, or the next tile's menu, can have it. A list just opening in that sheet closes without it.
 */
export const isFocusTaken = () => {
  const focused = document.activeElement
  return !!focused && focused !== document.body && !focused.closest('[role="menu"][data-closed]')
}
