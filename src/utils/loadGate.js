/**
 * Porte du premier chargement cloud : tant qu'elle est fermée, les sauvegardes attendent (wait())
 * puis repartent, dans l'ordre, de l'état fusionné avec le cloud — jamais d'un local périmé
 * ni des réglages par défaut d'un appareil neuf. Ouverte aussi si le cloud échoue (hors ligne).
 */
export const LOAD_GATE_MAX_WAIT_MS = 12000

/**
 * maxWaitMs : filet de sécurité si le chargement cloud reste bloqué (réseau qui ne répond ni ne
 * échoue) — la porte s'ouvre d'elle-même pour ne jamais retenir une pesée indéfiniment.
 */
export function createLoadGate({ maxWaitMs = LOAD_GATE_MAX_WAIT_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let release = null
  let timer = null
  let pending = Promise.resolve()
  const gate = {
    close() {
      if (release) return
      pending = new Promise((resolve) => {
        release = resolve
      })
      if (maxWaitMs > 0) timer = setTimer(() => gate.open(), maxWaitMs)
    },
    open() {
      if (timer) {
        clearTimer(timer)
        timer = null
      }
      if (!release) return
      release()
      release = null
    },
    wait: () => pending,
    isOpen: () => release === null,
  }
  return gate
}
