/**
 * Valideert en normaliseert externe / embed URL's zodat onveilige schema's
 * zoals `javascript:` of `data:` nooit als link of iframe src worden gebruikt.
 */
export function sanitizeSafeUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}
