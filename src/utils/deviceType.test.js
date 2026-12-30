import { describe, expect, it } from 'vitest'
import { getDeviceType } from './deviceType'

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'

describe('getDeviceType', () => {
  it('distingue un Mac d’un iPad qui se présente comme un Mac', () => {
    expect(getDeviceType({ userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0 })).toBe('mac')
    expect(getDeviceType({ userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios')
  })
  it('garde iPhone, Android et le reste', () => {
    expect(getDeviceType({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe('ios')
    expect(getDeviceType({ userAgent: 'Mozilla/5.0 (Linux; Android 15)' })).toBe('android')
    expect(getDeviceType({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)' })).toBe('other')
  })
})
