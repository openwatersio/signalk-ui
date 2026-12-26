/**
 * Where toasts begin, at every width: below the bars over every page, the page's own bar and its large title, so none
 * covers a title or a button. See usePublishedHeight.
 */
export const TOAST_TOP =
  'top-[calc(env(safe-area-inset-top)+var(--bars,0px)+var(--page-bar,0.5rem)+var(--page-title,0px)+0.5rem)]'
/** Over the page to sign in again, which covers the bars and has its title in the middle. */
export const COVERED_TOP = 'top-[calc(env(safe-area-inset-top)+0.5rem)]'
/** Below what has just arrived in Notifications. */
export const MESSAGE_TOP =
  'top-[calc(env(safe-area-inset-top)+var(--bars,0px)+var(--page-bar,0.5rem)+var(--page-title,0px)+0.5rem+var(--arrivals,0px))]'
