export function formatMonopolyCash(amount: number | undefined | null): string {
  const num = Number(amount ?? 0)
  const absFormatted = Math.abs(num).toLocaleString('nl-NL')
  return num < 0 ? `-€${absFormatted}` : `€${absFormatted}`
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

  return date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
}

export function formatClockTime(isoString: string | undefined | null): string {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function formatBuiltInType(builtInType: string | null | undefined): string {
  switch (builtInType) {
    case 'DEATH_BY_AI':
      return 'Death by AI'
    case 'WIKIPEDIA_RACE':
      return 'Wikipedia Race'
    case 'HOT_TAKE_VOTE':
      return 'Hot Take Vote'
    case 'NONE':
    case null:
    case undefined:
    case '':
      return 'Geen (extern / live)'
    default:
      return builtInType.replace(/_/g, ' ')
  }
}

export function isInteractiveBuiltIn(builtInType: string | null | undefined): boolean {
  return Boolean(builtInType && builtInType !== 'NONE')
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
