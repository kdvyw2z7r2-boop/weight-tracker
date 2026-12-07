/**
 * Porte du premier chargement cloud : tant qu'elle est fermée, les sauvegardes attendent (wait())
 * puis repartent, dans l'ordre, de l'état fusionné avec le cloud — jamais d'un local périmé
 * ni des réglages par défaut d'un appareil neuf. Ouverte aussi si le cloud échoue (hors ligne).
 */
export function createLoadGate() {
  let release = null
  let pending = Promise.resolve()
  return {
    close() {
      if (release) return
      pending = new Promise((resolve) => {
        release = resolve
      })
    },
    open() {
      if (!release) return
      release()
      release = null
    },
    wait: () => pending,
    isOpen: () => release === null,
  }
}
