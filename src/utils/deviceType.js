/** 'ios' | 'mac' | 'android' | 'other'. Un iPad se présente comme un Mac, mais avec un écran tactile. */
export function getDeviceType({ userAgent = '', platform = '', maxTouchPoints = 0 } = navigator) {
  if (/iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  if (/Macintosh/.test(userAgent)) return 'mac'
  return 'other'
}
