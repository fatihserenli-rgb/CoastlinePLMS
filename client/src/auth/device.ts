/** Describes this device for the session list (later: device management, FR-82). */
export interface DeviceInfo {
  deviceName: string
  platform: string
}

export function describeDevice(userAgent = navigator.userAgent, standalone = isStandalone()): DeviceInfo {
  const ua = userAgent
  const platform = /android/i.test(ua)
    ? 'Android'
    : /iphone|ipad|ipod/i.test(ua)
      ? 'iOS'
      : /windows/i.test(ua)
        ? 'Windows'
        : /cros/i.test(ua)
          ? 'ChromeOS'
          : /mac os x|macintosh/i.test(ua)
            ? 'macOS'
            : /linux/i.test(ua)
              ? 'Linux'
              : 'Unknown'
  const browser = /edg\//i.test(ua)
    ? 'Edge'
    : /samsungbrowser/i.test(ua)
      ? 'Samsung Internet'
      : /firefox|fxios/i.test(ua)
        ? 'Firefox'
        : /chrome|crios/i.test(ua)
          ? 'Chrome'
          : /safari/i.test(ua)
            ? 'Safari'
            : 'Browser'
  return { deviceName: standalone ? `PLMS app on ${platform}` : `${browser} on ${platform}`, platform }
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true
}
