/** The last part of a path, as words: navigation.speedOverGround is "Speed over ground". */
export function pathName(path: string) {
  const last = path.split('.').at(-1) ?? path
  const words = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
