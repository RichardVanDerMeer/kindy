const DEEP_LINK =
  /^kindy:\/\/(?:(upcoming)|(people|circles)\/([A-Za-z0-9_-]{1,64})|(people|circles))\/?$/

/**
 * Maps a kindy:// link (used by the home-screen widgets and launcher shortcuts)
 * to an app route. Only these exact shapes are accepted, so another app cannot
 * steer Kindy to an arbitrary place.
 */
export function routeForDeepLink(url: string): string | null {
  const match = DEEP_LINK.exec(url.trim())
  if (!match) return null
  if (match[1]) return '/upcoming'
  if (match[2]) return `/${match[2]}/${match[3]}`
  return `/${match[4]}`
}
