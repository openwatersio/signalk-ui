import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LOOKS, showLook, type Look } from '@/app/look'
import { Gallery } from './Gallery'
import './gallery.css'

const params = new URLSearchParams(location.search)
const asked = params.get('look') ?? ''
const look = Object.hasOwn(LOOKS, asked) ? (asked as Look) : 'light'

// Not the app's setTheme, which would save the choice for the app at the same address.
showLook(look)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gallery look={look} only={params.get('widget') ?? undefined} />
  </StrictMode>
)
