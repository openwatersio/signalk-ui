import { createContext } from 'react'

/** What is typed in the form's search box. */
export const FindContext = createContext('')

/** The address of one setting on a page, given its path in the page's form. */
export const settingAddress = (page: string, path: string[]) => `${page}?setting=${encodeURIComponent(path.join('_'))}`

/** The form's id for the setting the address asks for, which it scrolls to and marks. */
export const SoughtContext = createContext<string | undefined>(undefined)

/** How many times saving the form has found something wrong. */
export const AttemptContext = createContext(0)

/** Whether there is anything to look for in it. Without a letter or a digit there isn't. */
export const isSearch = (query: string) => /[\p{L}\p{N}]/u.test(query)
