import type { ActivityType, BuiltInRoundType, RoundCategory } from '@/types/gameday'

export interface RoundCategoryConfig {
  value: RoundCategory
  label: string
  badgeClass: string
}

export interface BuiltInModuleConfig {
  type: BuiltInRoundType
  badgeLabel: string
  heading: string
  placeholder: string
  submitButtonLabel: string
  updateButtonLabel: string
  hint: string
  supportsAutoScore?: boolean
}

export interface PowerupPresetConfig {
  name: string
  isSabotage: boolean
  description: string
  pointsDelta: number
}

export interface RoundTemplateConfig {
  label: string
  title: string
  category: RoundCategory
  builtInType: BuiltInRoundType
  description: string
  scenarioPrompt: string
  rules: string
  durationSeconds?: number
  pointsMultiplier?: number
}

export interface ActivityBadgeStyle {
  label: string
  badgeClass: string
  toneClass: string
}

export const QUICK_POINTS_DELTAS: readonly number[] = [5, 10, 25, -5, -10]
export const RANKING_POINTS_PRESETS: readonly number[] = [25, 15, 10, 5]
export const SUBMISSION_SCORE_PRESETS: readonly number[] = [0, 5, 10, 15, 25]

export const ROUND_CATEGORIES: readonly RoundCategoryConfig[] = [
  { value: 'PARTY', label: 'PARTY', badgeClass: 'gd-badge-lime' },
  { value: 'MINIGAME', label: 'MINIGAME (In-App)', badgeClass: 'gd-badge-emerald' },
  { value: 'AI_SURVIVAL', label: 'AI_SURVIVAL', badgeClass: 'gd-badge-emerald' },
  { value: 'WIKIPEDIA', label: 'WIKIPEDIA', badgeClass: 'gd-badge-lime' },
  { value: 'TRIVIA', label: 'TRIVIA', badgeClass: 'gd-badge-emerald' },
  { value: 'SPEEDRUN', label: 'SPEEDRUN', badgeClass: 'gd-badge-lime' },
  { value: 'EXTERNAL', label: 'EXTERNAL (Minecraft / Gartic / Chess)', badgeClass: 'gd-badge-muted' },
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
    hint: 'De host en kijkers zien de plannen; beste of grappigste overleving scoort de punten.',
  },
  WIKIPEDIA_RACE: {
    type: 'WIKIPEDIA_RACE',
    badgeLabel: 'Wikipedia Race',
    heading: 'Wikipedia Race — Jouw Route & Stappen',
    placeholder: 'Noteer je geklikte artikelen (bijv. Pannenkoek -> Bloem -> Fysica)...',
    submitButtonLabel: 'Stuur Route In',
    updateButtonLabel: 'Route Bijwerken',
    hint: 'Minste kliks wint! Het systeem herkent automatisch je aantal stappen.',
    supportsAutoScore: true,
  },
  HOT_TAKE_VOTE: {
    type: 'HOT_TAKE_VOTE',
    badgeLabel: 'Hot Takes / Stemmen',
    heading: 'Hot Takes — Stem & Verdedig',
    placeholder: 'Geef een korte, scherpe onderbouwing voor jouw stem...',
    submitButtonLabel: 'Stem & Pitch Versturen',
    updateButtonLabel: 'Stem Bijwerken',
    hint: 'Kies Eens, Oneens of Chaos en drop je argument.',
    supportsAutoScore: true,
  },
  TRIVIA: {
    type: 'TRIVIA',
    badgeLabel: 'Trivia Challenge',
    heading: 'Trivia — Jouw Antwoord',
    placeholder: 'Typ je definitieve trivia-antwoord...',
    submitButtonLabel: 'Antwoord Insturen',
    updateButtonLabel: 'Antwoord Bijwerken',
    hint: 'Snel en juist antwoorden levert maximale ronde-punten op.',
  },
  REACTION_TEST: {
    type: 'REACTION_TEST',
    badgeLabel: 'Reaction Duel',
    heading: 'Reaction Duel — Klik zo snel als je kan!',
    placeholder: '',
    submitButtonLabel: 'Score Versturen',
    updateButtonLabel: 'Nieuwe Tijd Versturen',
    hint: 'Wacht tot het vlak groen wordt en klik! De snelste reactietijd (ms) pakt automatisch de hoogste ranking.',
    supportsAutoScore: true,
  },
  REACTION_SCORE: {
    type: 'REACTION_SCORE',
    badgeLabel: 'Reaction Score',
    heading: 'Reaction Score — Klik zo snel als je kan!',
    placeholder: '',
    submitButtonLabel: 'Score Versturen',
    updateButtonLabel: 'Nieuwe Score Versturen',
    hint: 'Wacht tot het vlak groen kleurt en klik direct. Je snelste ms-score gaat naar de live tussenstand.',
    supportsAutoScore: true,
  },
  NUMBER_DUEL: {
    type: 'NUMBER_DUEL',
    badgeLabel: 'Number Duel',
    heading: 'Number Duel — Kies jouw getal (1–100)',
    placeholder: '',
    submitButtonLabel: 'Getal Locken',
    updateButtonLabel: 'Getal Aanpassen',
    hint: 'Kies een getal tussen 1 en 100. De host kan automatisch scoren op het winnende doelgetal!',
    supportsAutoScore: true,
  },
  EMBED_URL: {
    type: 'EMBED_URL',
    badgeLabel: 'Ingebouwde Game-Embed',
    heading: 'Ingebouwde Game — Speel & Stuur Score In',
    placeholder: 'Vul eventueel je eindscore, ronde-uitkomst of opmerking in...',
    submitButtonLabel: 'Resultaat Insturen',
    updateButtonLabel: 'Resultaat Bijwerken',
    hint: 'Speel het spel direct in het ingebouwde venster en stuur je resultaat door naar de host.',
  },
}

export function getRoundCategoryConfig(category: string | undefined | null): RoundCategoryConfig {
  const found = ROUND_CATEGORIES.find((c) => c.value === category)
  if (found) return found
  return {
    value: category || 'OTHER',
    label: category || 'OTHER',
    badgeClass: 'gd-badge-lime',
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
    name: 'Dubbele Puntenkaart',
    isSabotage: false,
    description: 'Verdient dubbele punten bij de volgende minigame of ronde.',
    pointsDelta: 0,
  },
  {
    name: 'Shield',
    isSabotage: false,
    description: 'Blokkeert de eerstvolgende sabotage of strafpunten.',
    pointsDelta: 0,
  },
  {
    name: 'Blindfold 30s',
    isSabotage: true,
    description: 'Moet 30 seconden geblinddoekt of zonder scherm spelen.',
    pointsDelta: 0,
  },
  {
    name: 'Punten-Belasting',
    isSabotage: true,
    description: 'Levert direct strafpunten in voor het algemeen klassement.',
    pointsDelta: -10,
  },
]

export const ROUND_TEMPLATES: readonly RoundTemplateConfig[] = [
  {
    label: 'Death by AI',
    title: 'Death by AI — Overleef de Chaos',
    category: 'AI_SURVIVAL',
    builtInType: 'DEATH_BY_AI',
    description: 'Iedere speler schrijft een overlevingsplan op het scenario hieronder.',
    scenarioPrompt:
      'Je zit vast in een lift met een losgebroken struisvogel en maar één banaan op zak. Hoe overleef je?',
    rules: 'Maximaal 3 zinnen. Creativiteit > realisme.',
    durationSeconds: 120,
    pointsMultiplier: 1,
  },
  {
    label: 'Reaction Duel (Auto-score)',
    title: 'Reaction Duel — Snelle Reflexen',
    category: 'MINIGAME',
    builtInType: 'REACTION_TEST',
    description: 'Ingebouwde reactietest in de browser. Laagste milliseconden wint!',
    scenarioPrompt: 'Klik zodra het scherm groen kleurt. Valse start telt niet!',
    rules: 'Beste tijd na 1 poging wordt direct naar de host gestuurd.',
    durationSeconds: 90,
    pointsMultiplier: 1,
  },
  {
    label: 'Number Duel (1–100)',
    title: 'Number Duel — Dichtst bij het Doel',
    category: 'MINIGAME',
    builtInType: 'NUMBER_DUEL',
    description: 'Kies een geheim getal tussen 1 en 100. De host onthult het doelgetal.',
    scenarioPrompt: 'Wie het dichtst bij het doelgetal (of het unieke laagste getal) zit wint!',
    rules: 'Geen overleg met andere spelers.',
    durationSeconds: 60,
    pointsMultiplier: 1,
  },
  {
    label: 'Hot Takes (2x Punten)',
    title: 'Hot Takes — Dubbele Punten Ronde',
    category: 'PARTY',
    builtInType: 'HOT_TAKE_VOTE',
    description: 'Breng je stem uit en overtuig de groep van jouw gelijk voor dubbele punten!',
    scenarioPrompt: 'Ananas op pizza is beter dan extra kaas. Eens of oneens?',
    rules: 'Stem eerst, verdedig daarna live in Discord.',
    durationSeconds: 90,
    pointsMultiplier: 2,
  },
  {
    label: 'Wikipedia Race',
    title: 'Wikipedia Race',
    category: 'WIKIPEDIA',
    builtInType: 'WIKIPEDIA_RACE',
    description: 'Klik in zo min mogelijk stappen van het startartikel naar het doelartikel.',
    scenarioPrompt: 'Van "Pannenkoek" naar "Kwantummechanica" — vul je stappen in!',
    rules: 'Geen Ctrl+F en geen zoekbalk gebruiken.',
    durationSeconds: 180,
    pointsMultiplier: 1,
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
  if (item.type === 'UNDO') {
    return { label: 'UNDO', badgeClass: 'gd-badge-muted', toneClass: 'tone-round' }
  }
  if (item.type === 'ROUND') {
    return { label: 'RONDE', badgeClass: 'gd-badge-emerald', toneClass: 'tone-round' }
  }
  if (item.type === 'MISSION') {
    return { label: 'OPDRACHT', badgeClass: 'gd-badge-lime', toneClass: 'tone-powerup' }
  }
  if (item.type === 'SUBMISSION') {
    return { label: 'INZENDING', badgeClass: 'gd-badge-emerald', toneClass: 'tone-round' }
  }
  return { label: 'PUNTEN', badgeClass: 'gd-badge-emerald', toneClass: 'tone-default' }
}
