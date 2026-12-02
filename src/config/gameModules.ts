import type { ActivityType, GameTemplate, RoundCategory, SocialLinks } from '@/types/gameday'

export interface RoundCategoryConfig {
  value: RoundCategory
  label: string
  badgeClass: string
}

export interface ActivityBadgeStyle {
  label: string
  badgeClass: string
}

export const QUICK_POINTS_DELTAS: readonly number[] = [5, 10, 25, -5, -10]
export const RANKING_POINTS_PRESETS: readonly number[] = [25, 15, 10, 5]

export const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/channel/UCpWJZw_9IhkxYit9y1lpvHQ'
export const YOUTUBE_CHANNEL_ID = 'UCpWJZw_9IhkxYit9y1lpvHQ'
export const TWITCH_CHANNEL_URL = 'https://www.twitch.tv/vicsoffyt'
export const TWITCH_CHANNEL_NAME = 'vicsoffyt'

export const DEFAULT_HOST_SOCIALS: SocialLinks = {
  youtube: YOUTUBE_CHANNEL_URL,
  twitch: TWITCH_CHANNEL_URL,
}

export const ROUND_CATEGORIES: readonly RoundCategoryConfig[] = [
  { value: 'PARTY', label: 'PARTY (Gartic / Jackbox / Sketchful)', badgeClass: 'gd-badge-lime' },
  { value: 'MINECRAFT', label: 'MINECRAFT', badgeClass: 'gd-badge-emerald' },
  { value: 'SHOOTER', label: 'SHOOTER / ARENA', badgeClass: 'gd-badge-amber' },
  { value: 'RACING', label: 'RACING / SPORT', badgeClass: 'gd-badge-lime' },
  { value: 'TRIVIA', label: 'TRIVIA / QUIZ', badgeClass: 'gd-badge-emerald' },
  { value: 'STRATEGY', label: 'STRATEGY / BOARD', badgeClass: 'gd-badge-emerald' },
  { value: 'SPEEDRUN', label: 'SPEEDRUN / ARCADE', badgeClass: 'gd-badge-lime' },
  { value: 'COOP', label: 'CO-OP / SURVIVAL', badgeClass: 'gd-badge-emerald' },
  { value: 'EXTERNAL', label: 'OVERIGE EXTERNE GAME', badgeClass: 'gd-badge-muted' },
]

export const DEFAULT_GAME_TEMPLATES: readonly GameTemplate[] = [
  {
    id: 'tpl-gartic',
    title: 'Gartic Phone — Chaos Tekenen',
    category: 'PARTY',
    description: 'Teken en raad hilarische zinnen in meerdere snelle rondes.',
    rules: 'Geen tekst in tekeningen schrijven. Beste album / meeste punten wint.',
    gameUrl: 'https://garticphone.com/',
    pointsDistribution: '1e: 25 pt, 2e: 15 pt, 3e: 10 pt, deelname: 5 pt',
    suggestedPlayers: 6,
  },
  {
    id: 'tpl-minecraft-uhc',
    title: 'Minecraft — Mini Challenge / PvP',
    category: 'MINECRAFT',
    description: 'Snelle Minecraft arena of verzamelopdracht op de gedeelde server.',
    rules: 'Gebruik alleen toegestane gear; laatste overlevende of snelste bouwer wint.',
    gameUrl: 'https://www.minecraft.net/',
    pointsDistribution: 'Winnaar: 30 pt, #2: 20 pt, #3: 10 pt',
    suggestedPlayers: 6,
  },
  {
    id: 'tpl-skribbl',
    title: 'Skribbl.io — Raad het Woord',
    category: 'PARTY',
    description: 'Klassiek tekenen en raden in de browser.',
    rules: 'Woord snel typen voor maximale score.',
    gameUrl: 'https://skribbl.io/',
    pointsDistribution: 'Top 3 uit eindstand: 25 / 15 / 10 pt',
    suggestedPlayers: 6,
  },
  {
    id: 'tpl-geoguessr',
    title: 'GeoGuessr — Wereld Duel',
    category: 'STRATEGY',
    description: 'Zoek uit waar op de wereld je bent gedropt en scoor maximale punten.',
    rules: 'Geen externe zoekhulpmiddelen gebruiken.',
    gameUrl: 'https://www.geoguessr.com/',
    pointsDistribution: '1e: 25 pt, 2e: 15 pt, 3e: 10 pt',
    suggestedPlayers: 4,
  },
  {
    id: 'tpl-jklm',
    title: 'BombParty (JKLM.fun)',
    category: 'SPEEDRUN',
    description: 'Typ razendsnel woorden met de gevraagde lettercombinatie voordat de bom ontploft.',
    rules: '2 levens per speler, laatste overlevende wint de ronde.',
    gameUrl: 'https://jklm.fun/',
    pointsDistribution: 'Winnaar: 25 pt, Runner-up: 15 pt',
    suggestedPlayers: 6,
  },
  {
    id: 'tpl-chess',
    title: 'Lichess / Chess.com — Blitz Toernooi',
    category: 'STRATEGY',
    description: 'Snelle 3+2 blitz-partijtjes in mini-bracket.',
    rules: 'Geen engines/hulp. Direct doorspelen.',
    gameUrl: 'https://lichess.org/',
    pointsDistribution: 'Per winst: 15 pt, Toernooiwinnaar: +15 bonus',
    suggestedPlayers: 4,
  },
]

export const GAME_PREFERENCE_LEVELS = [
  'Beginner',
  'Casual',
  'Gemiddeld',
  'Ervaren',
  'Tryhard / Pro',
] as const

export const SOCIAL_PLATFORM_LABELS: ReadonlyArray<{
  key: keyof SocialLinks
  label: string
  placeholder: string
  prefix?: string
}> = [
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@jouwkanaal' },
  { key: 'twitch', label: 'Twitch', placeholder: 'https://twitch.tv/jouwnaam' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@jouwnaam' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/jouwnaam' },
  { key: 'discord', label: 'Discord (tag of invite)', placeholder: 'bijv. gebruikersnaam' },
  { key: 'steam', label: 'Steam (profiel-URL of code)', placeholder: 'https://steamcommunity.com/id/...' },
  { key: 'snapchat', label: 'Snapchat (@gebruiker)', placeholder: 'bijv. @snapnaam' },
  { key: 'x', label: 'X / Twitter', placeholder: 'https://x.com/jouwnaam' },
]

export function getRoundCategoryConfig(category: string | undefined | null): RoundCategoryConfig {
  const found = ROUND_CATEGORIES.find((c) => c.value === category)
  if (found) return found
  return {
    value: category || 'EXTERNAL',
    label: category || 'EXTERNAL',
    badgeClass: 'gd-badge-lime',
  }
}

export function getActivityBadgeStyle(item: {
  type: ActivityType
  isSabotage?: boolean
}): ActivityBadgeStyle {
  if (item.isSabotage || item.type === 'SABOTAGE') {
    return { label: 'SABOTAGE', badgeClass: 'gd-badge-amber' }
  }
  if (item.type === 'POWERUP') {
    return { label: 'POWERUP', badgeClass: 'gd-badge-lime' }
  }
  if (item.type === 'UNDO') {
    return { label: 'UNDO', badgeClass: 'gd-badge-muted' }
  }
  if (item.type === 'ROUND') {
    return { label: 'GAME', badgeClass: 'gd-badge-emerald' }
  }
  if (item.type === 'MISSION') {
    return { label: 'OPDRACHT', badgeClass: 'gd-badge-lime' }
  }
  return { label: 'PUNTEN', badgeClass: 'gd-badge-emerald' }
}
