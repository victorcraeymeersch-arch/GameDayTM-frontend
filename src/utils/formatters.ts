import type { SocialLinks } from '@/types/gameday'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const POINT_KEYS = [
  'points',
  'totalPoints',
  'score',
  'currentPoints',
  'pointsAwarded',
  'deltaPoints',
] as const

/**
 * Leest het puntental consistent uit uiteenlopende backend-veldnamen
 * (points, totalPoints, score, currentPoints, pointsAwarded).
 */
export function resolvePointsValue(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return parsed
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    for (const key of POINT_KEYS) {
      const val = obj[key]
      if (typeof val === 'number' && Number.isFinite(val)) return val
      if (typeof val === 'string' && val.trim() !== '') {
        const parsed = Number(val)
        if (Number.isFinite(parsed)) return parsed
      }
    }
  }
  return fallback
}

export function formatSignedPoints(delta: number | undefined | null): string {
  const num = Number(delta ?? 0)
  if (num > 0) return `+${num}`
  return `${num}`
}

export function formatRelativeTime(isoString: string | undefined | null): string {
  if (!isoString) return ''
  const date = new Date(isoString)
  const ts = date.getTime()
  if (Number.isNaN(ts)) return ''

  const diffSec = Math.floor((Date.now() - ts) / 1000)
  if (diffSec < 10) return 'zojuist'
  if (diffSec < 60) return `${diffSec}s geleden`

  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m geleden`

  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}u geleden`

  return date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
}

export function formatClockTime(isoString: string | undefined | null): string {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function formatDurationSeconds(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) {
    return '—'
  }
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(clamped / 3600)
  const mins = Math.floor((clamped % 3600) / 60)
  const secs = clamped % 60
  if (hours > 0) {
    return `${hours}u ${String(mins).padStart(2, '0')}m`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function formatDurationReadable(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) {
    return 'Onbekende duur'
  }
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60)
    const remMins = mins % 60
    return `${hrs}u ${remMins}m`
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins} min`
  }
  return `${secs} sec`
}

export function computeRoundDurationSeconds(
  startedAt: string | null | undefined,
  endedAt: string | null | undefined,
  explicitDurationSeconds?: number | null,
): number | null {
  if (typeof explicitDurationSeconds === 'number' && explicitDurationSeconds > 0) {
    return Math.round(explicitDurationSeconds)
  }
  if (!startedAt) return null
  const startMs = new Date(startedAt).getTime()
  const endMs = endedAt ? new Date(endedAt).getTime() : Date.now()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null
  return Math.max(1, Math.round((endMs - startMs) / 1000))
}

export function formatMissionStatus(status: string | undefined): string {
  switch (status) {
    case 'COMPLETED':
      return 'VOLTOOID'
    case 'FAILED':
      return 'MISLUKT'
    default:
      return 'ACTIEF'
  }
}

export interface FormattedSocialBadge {
  key: string
  label: string
  displayValue: string
  href: string | null
}

export function formatSocialBadges(socials: SocialLinks | null | undefined): FormattedSocialBadge[] {
  if (!socials || typeof socials !== 'object') return []

  const labelMap: Record<string, string> = {
    youtube: 'YouTube',
    twitch: 'Twitch',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    discord: 'Discord',
    steam: 'Steam',
    snapchat: 'Snapchat',
    x: 'X',
    website: 'Link',
  }

  const out: FormattedSocialBadge[] = []
  for (const [key, rawVal] of Object.entries(socials)) {
    const val = typeof rawVal === 'string' ? rawVal.trim() : ''
    if (!val) continue
    const safeUrl = sanitizeSafeUrl(val)
    let derivedUrl = safeUrl
    if (!derivedUrl) {
      const cleanHandle = val.replace(/^@/, '')
      if (key === 'twitch') derivedUrl = `https://www.twitch.tv/${encodeURIComponent(cleanHandle)}`
      else if (key === 'youtube' && !val.includes(' '))
        derivedUrl = `https://www.youtube.com/@${encodeURIComponent(cleanHandle)}`
      else if (key === 'tiktok') derivedUrl = `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}`
      else if (key === 'instagram') derivedUrl = `https://www.instagram.com/${encodeURIComponent(cleanHandle)}`
      else if (key === 'x') derivedUrl = `https://x.com/${encodeURIComponent(cleanHandle)}`
    }

    out.push({
      key,
      label: labelMap[key] ?? key,
      displayValue: val,
      href: derivedUrl,
    })
  }
  return out
}
