const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * Raccourcis clavier (Mac) : N = nouvelle pesée, 1 à 5 = écrans. Les chiffres sont lus sur la touche
 * physique (`code`) : sur un clavier AZERTY, la touche 1 produit « & ».
 */
export function shortcutFor(event) {
  if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return null
  const target = event.target
  if (TYPING_TAGS.has(target?.tagName) || target?.isContentEditable) return null

  if (event.key?.toLowerCase() === 'n') return { type: 'add' }
  const digit = event.code?.match(/^(?:Digit|Numpad)([1-5])$/)
  return digit ? { type: 'tab', index: Number(digit[1]) - 1 } : null
}
