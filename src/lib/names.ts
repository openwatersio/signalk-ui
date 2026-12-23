/** Orders text the same way on every device, for telling apart what is otherwise equal. */
export const inCodeOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** The last part of a path, as words: navigation.speedOverGround is "Speed over ground". */
export function pathName(path: string) {
  const last = path.split('.').at(-1) ?? path
  const words = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
