import { useEffect, useRef } from 'react'
import { isAnyDialogOpen } from './dialogStack'
import { shortcutFor } from '../utils/shortcuts'

/** Raccourcis clavier globaux, inactifs tant qu'un dialogue est ouvert. */
function useShortcuts({ onAdd, onTab, enabled = true }) {
  const handlers = useRef({ onAdd, onTab })
  useEffect(() => {
    handlers.current = { onAdd, onTab }
  })

  useEffect(() => {
    if (!enabled) return undefined
    const onKeyDown = (event) => {
      const shortcut = shortcutFor(event)
      if (!shortcut || isAnyDialogOpen()) return
      event.preventDefault()
      if (shortcut.type === 'add') handlers.current.onAdd()
      else handlers.current.onTab(shortcut.index)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}

export default useShortcuts
