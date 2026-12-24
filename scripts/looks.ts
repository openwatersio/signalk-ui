/** What the boat reports for each look, so that a run always starts from the same colors. */
export const LOOKS = {
  light: { 'environment.displayMode': null, 'environment.mode': 'day', 'navigation.state': 'sailing' },
  dark: { 'environment.displayMode': null, 'environment.mode': 'night', 'navigation.state': 'anchored' },
  night: { 'environment.displayMode': null, 'environment.mode': 'night', 'navigation.state': 'sailing' }
}
