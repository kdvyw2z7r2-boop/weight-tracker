import { describe, expect, it, vi } from 'vitest'
import { createLoadGate } from './loadGate'

describe('createLoadGate', () => {
  it('ouverte par défaut : wait() se résout tout de suite', async () => {
    const gate = createLoadGate()
    expect(gate.isOpen()).toBe(true)
    await expect(gate.wait()).resolves.toBeUndefined()
  })

  it('fermée pendant le 1er chargement : les sauvegardes attendent, puis passent dans l’ordre après le cloud', async () => {
    const gate = createLoadGate()
    gate.close()
    const log = []
    let state = 'local'
    const save = async (name) => {
      await gate.wait()
      log.push(`${name}@${state}`)
    }
    const a = save('a')
    const b = save('b')
    await Promise.resolve()
    expect(log).toEqual([])
    state = 'cloud-fusionné'
    gate.open()
    await Promise.all([a, b])
    expect(log).toEqual(['a@cloud-fusionné', 'b@cloud-fusionné'])
  })

  it('close() répété garde la même attente ; open() idempotent', async () => {
    const gate = createLoadGate()
    gate.close()
    const p = gate.wait()
    gate.close()
    expect(gate.wait()).toBe(p)
    gate.open()
    gate.open()
    await p
    expect(gate.isOpen()).toBe(true)
  })

  it("s'ouvre seule après le délai maximal si le cloud ne répond pas", async () => {
    vi.useFakeTimers()
    try {
      const gate = createLoadGate({ maxWaitMs: 1000 })
      gate.close()
      expect(gate.isOpen()).toBe(false)
      vi.advanceTimersByTime(999)
      expect(gate.isOpen()).toBe(false)
      vi.advanceTimersByTime(1)
      expect(gate.isOpen()).toBe(true)
      await gate.wait()
    } finally {
      vi.useRealTimers()
    }
  })
})
