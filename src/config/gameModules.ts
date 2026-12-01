import type { ActivityType, BuiltInRoundType, RoundCategory } from '@/types/gameday'

export interface RoundCategoryConfig {
  value: RoundCategory
  label: string
  badgeClass: string
  highlightMonopoly?: boolean
}

export interface BuiltInModuleConfig {
  type: BuiltInRoundType
  badgeLabel: string
  heading: string
  placeholder: string
  submitButtonLabel: string
  updateButtonLabel: string
  hint: string
}

export interface PowerupPresetConfig {
  name: string
  isSabotage: boolean
  description: string
  pointsDelta: number
  monopolyDelta: number
}

export interface RoundTemplateConfig {
  label: string
  title: string
  category: RoundCategory
  builtInType: BuiltInRoundType
  description: string
  scenarioPrompt: string
}

export interface ActivityBadgeStyle {
  label: string
  badgeClass: string
  toneClass: string
}

export const QUICK_POINTS_DELTAS: readonly number[] = [5, 10, 25, -5, -10]
export const QUICK_MONOPOLY_DELTAS: readonly number[] = [100, 200, 500, -200]
export const SUBMISSION_SCORE_PRESETS: readonly number[] = [0, 5, 10, 15, 20]

export const ROUND_CATEGORIES: readonly RoundCategoryConfig[] = [
  { value: 'PARTY', label: 'PARTY', badgeClass: 'gd-badge-lime' },
  {
    value: 'BOARDGAME',
    label: 'BOARDGAME (Monopoly Focus)',
    badgeClass: 'gd-badge-amber',
    highlightMonopoly: true,
  },
  { value: 'AI_SURVIVAL', label: 'AI_SURVIVAL', badgeClass: 'gd-badge-emerald' },
  { value: 'WIKIPEDIA', label: 'WIKIPEDIA', badgeClass: 'gd-badge-lime' },
  { value: 'TRIVIA', label: 'TRIVIA', badgeClass: 'gd-badge-emerald' },
  { value: 'SPEEDRUN', label: 'SPEEDRUN', badgeClass: 'gd-badge-lime' },
  { value: 'OTHER', label: 'OTHER', badgeClass: 'gd-badge-muted' },
]

export const BUILT_IN_MODULES: Record<string, BuiltInModuleConfig> = {
  DEATH_BY_AI: {
    type: 'DEATH_BY_AI',
    badgeLabel: 'Death by AI',
    heading: 'Death by AI — Jouw Overlevingsplan',
    placeholder:
      'Beschrijf zo creatief (of tactisch) mogelijk hoe je dit scenario overleeft...',
    submitButtonLabel: 'Stuur Overlevingsplan In',
    updateButtonLabel: 'Overlevingsplan Bijwerken',
    hint: 'De host beoordeelt alle overlevingsplannen op creativiteit en overlevingskans.',
  },
  WIKIPEDIA_RACE: {
    type: 'WIKIPEDIA_RACE',
    badgeLabel: 'Wikipedia Race',
    heading: 'Wikipedia Race — Jouw Route / Bewijs',
    placeholder: 'Noteer je geklikte artikelen, aantal stappen of eindtijd...',
    submitButtonLabel: 'Stuur Route In',
    updateButtonLabel: 'Route Bijwerken',
    hint: 'Geen Ctrl+F gebruiken als de host dat verboden heeft!',
  },
  HOT_TAKE_VOTE: {
    type: 'HOT_TAKE_VOTE',
    badgeLabel: 'Hot Take Vote',
    heading: 'Hot Take Vote — Jouw Antwoord',
    placeholder: 'Drop hier je hot take of verdediging...',
    submitButtonLabel: 'Stuur Antwoord In',
    updateButtonLabel: 'Antwoord Bijwerken',
    hint: 'De meest spraakmakende of beste verdediging pakt de punten.',
  },
}

export function getRoundCategoryConfig(category: string | undefined | null): RoundCategoryConfig {
  const found = ROUND_CATEGORIES.find((c) => c.value === category)
  if (found) return found
  return {
    value: category || 'OTHER',
    label: category || 'OTHER',
    badgeClass: 'gd-badge-lime',
    highlightMonopoly: Boolean(category?.toUpperCase().includes('MONOPOLY')),
  }
}

export function getBuiltInModuleConfig(
  builtInType: string | null | undefined,
): BuiltInModuleConfig {
  if (builtInType && BUILT_IN_MODULES[builtInType]) {
    return BUILT_IN_MODULES[builtInType]
  }
  const readable = builtInType ? builtInType.replace(/_/g, ' ') : 'Ingebouwde Ronde'
  return {
    type: builtInType || 'CUSTOM',
    badgeLabel: readable,
    heading: `${readable} — Jouw Inzending`,
    placeholder: 'Typ hier je actie, plan of antwoord voor de host...',
    submitButtonLabel: 'Verstuur Inzending',
    updateButtonLabel: 'Inzending Bijwerken',
    hint: 'Aangestuurd door de modulaire GameDay™ ronde-module.',
  }
}

export const POWERUP_PRESETS: readonly PowerupPresetConfig[] = [
  {
    name: 'Dubbele Belasting',
    isSabotage: true,
    description: 'Betaal dubbele huur of belasting bij de volgende beurt.',
    pointsDelta: 0,
    monopolyDelta: -200,
  },
  {
    name: 'Reverse Turn',
    isSabotage: true,
    description: 'De speelvolgorde draait direct om.',
    pointsDelta: 0,
    monopolyDelta: 0,
  },
  {
    name: 'Shield',
    isSabotage: false,
    description: 'Blokkeert de eerstvolgende sabotage of straf.',
    pointsDelta: 0,
    monopolyDelta: 0,
  },
  {
    name: 'Blindfold 30s',
    isSabotage: true,
    description: 'Moet 30 seconden geblinddoekt of zonder scherm spelen.',
    pointsDelta: 0,
    monopolyDelta: 0,
  },
]

export const ROUND_TEMPLATES: readonly RoundTemplateConfig[] = [
  {
    label: 'Death by AI Twist',
    title: 'Death by AI — Overleef de Chaos',
    category: 'AI_SURVIVAL',
    builtInType: 'DEATH_BY_AI',
    description: 'Iedere speler schrijft een overlevingsplan op het scenario hieronder.',
    scenarioPrompt:
      'Je zit vast in een lift met een losgebroken struisvogel en maar één banaan op zak. Hoe overleef je?',
  },
  {
    label: 'Monopoly Boardgame',
    title: 'Monopoly Live — Dubbele Huur Ronde',
    category: 'BOARDGAME',
    builtInType: 'NONE',
    description: 'Monopoly cash telt extra mee! Powerups en sabotages staan scherp.',
    scenarioPrompt: '',
  },
  {
    label: 'Wikipedia Speedrun',
    title: 'Wikipedia Race',
    category: 'WIKIPEDIA',
    builtInType: 'WIKIPEDIA_RACE',
    description: 'Klik in zo min mogelijk stappen van het startartikel naar het doelartikel.',
    scenarioPrompt: 'Van "Pannenkoek" naar "Kwantummechanica" — deel je route!',
  },
]

export function getActivityBadgeStyle(item: {
  type: ActivityType
  isSabotage?: boolean
}): ActivityBadgeStyle {
  if (item.isSabotage || item.type === 'SABOTAGE') {
    return { label: 'SABOTAGE', badgeClass: 'gd-badge-amber', toneClass: 'tone-sabotage' }
  }
  if (item.type === 'POWERUP') {
    return { label: 'POWERUP', badgeClass: 'gd-badge-lime', toneClass: 'tone-powerup' }
  }
  if (item.type === 'MONOPOLY') {
    return { label: 'MONOPOLY', badgeClass: 'gd-badge-amber', toneClass: 'tone-monopoly' }
  }
  if (item.type === 'ROUND') {
    return { label: 'RONDE', badgeClass: 'gd-badge-emerald', toneClass: 'tone-round' }
  }
  if (item.type === 'MISSION') {
    return { label: 'OPDRACHT', badgeClass: 'gd-badge-lime', toneClass: 'tone-powerup' }
  }
  return { label: 'PUNTEN', badgeClass: 'gd-badge-emerald', toneClass: 'tone-default' }
}
