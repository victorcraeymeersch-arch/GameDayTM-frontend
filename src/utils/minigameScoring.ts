import { RANKING_POINTS_PRESETS } from '@/config/gameModules'
import type { RoundSubmission } from '@/types/gameday'

export interface ParsedMinigameSubmission {
  kind: 'REACTION_TEST' | 'NUMBER_DUEL' | 'WIKIPEDIA_RACE' | 'HOT_TAKE_VOTE' | 'TEXT'
  numericValue: number | null
  badgeLabel: string | null
  cleanText: string
}

export function isReactionRoundType(builtInType: string | null | undefined): boolean {
  return builtInType === 'REACTION_TEST' || builtInType === 'REACTION_SCORE'
}

export function parseSubmissionMetrics(
  content: string,
  builtInType?: string | null,
  explicitScoreMetric?: number | null,
): ParsedMinigameSubmission {
  const reactionMatch = content.match(/^\[REACTION_(?:MS|SCORE):\s*(\d+)\]\s*(.*)$/is)
  if (reactionMatch) {
    const ms = Number(reactionMatch[1])
    return {
      kind: 'REACTION_TEST',
      numericValue: Number.isFinite(ms) ? ms : null,
      badgeLabel: `${ms} ms`,
      cleanText: reactionMatch[2]?.trim() || `${ms} ms reactietijd`,
    }
  }

  const duelMatch = content.match(/^\[DUEL_GUESS:\s*(-?\d+(?:\.\d+)?)\]\s*(.*)$/is)
  if (duelMatch) {
    const num = Number(duelMatch[1])
    return {
      kind: 'NUMBER_DUEL',
      numericValue: Number.isFinite(num) ? num : null,
      badgeLabel: `Getal: ${num}`,
      cleanText: duelMatch[2]?.trim() || `Gekozen getal: ${num}`,
    }
  }

  const wikiMatch = content.match(/^\[WIKI_STEPS:\s*(\d+)\]\s*(.*)$/is)
  if (wikiMatch) {
    const steps = Number(wikiMatch[1])
    return {
      kind: 'WIKIPEDIA_RACE',
      numericValue: Number.isFinite(steps) ? steps : null,
      badgeLabel: `${steps} stappen`,
      cleanText: wikiMatch[2]?.trim() || `${steps} stappen`,
    }
  }

  const voteMatch = content.match(/^\[HOT_TAKE:\s*(EENS|ONEENS|CHAOS)\]\s*(.*)$/is)
  if (voteMatch) {
    const stance = voteMatch[1]?.toUpperCase() ?? 'EENS'
    return {
      kind: 'HOT_TAKE_VOTE',
      numericValue: null,
      badgeLabel: stance,
      cleanText: voteMatch[2]?.trim() || stance,
    }
  }

  if (isReactionRoundType(builtInType)) {
    if (explicitScoreMetric !== null && explicitScoreMetric !== undefined) {
      return {
        kind: 'REACTION_TEST',
        numericValue: explicitScoreMetric,
        badgeLabel: `${explicitScoreMetric} ms`,
        cleanText: content,
      }
    }
    const fallbackMs = content.match(/(\d+)\s*ms/i)
    if (fallbackMs) {
      const ms = Number(fallbackMs[1])
      return {
        kind: 'REACTION_TEST',
        numericValue: ms,
        badgeLabel: `${ms} ms`,
        cleanText: content,
      }
    }
  }

  if (
    builtInType === 'NUMBER_DUEL' &&
    explicitScoreMetric !== null &&
    explicitScoreMetric !== undefined
  ) {
    return {
      kind: 'NUMBER_DUEL',
      numericValue: explicitScoreMetric,
      badgeLabel: `Getal: ${explicitScoreMetric}`,
      cleanText: content,
    }
  }

  if (
    builtInType === 'WIKIPEDIA_RACE' &&
    explicitScoreMetric !== null &&
    explicitScoreMetric !== undefined
  ) {
    return {
      kind: 'WIKIPEDIA_RACE',
      numericValue: explicitScoreMetric,
      badgeLabel: `${explicitScoreMetric} stappen`,
      cleanText: content,
    }
  }

  return {
    kind: 'TEXT',
    numericValue:
      explicitScoreMetric !== null && explicitScoreMetric !== undefined
        ? explicitScoreMetric
        : null,
    badgeLabel:
      explicitScoreMetric !== null && explicitScoreMetric !== undefined
        ? `${explicitScoreMetric}`
        : null,
    cleanText: content,
  }
}

export interface SuggestedScoreResult {
  submissionId: string
  suggestedPoints: number
  suggestedNote: string
}

/**
 * Berekent automatisch een puntenvoorstel op basis van het minigame-type
 * (laagste ms bij Reaction Test/Score, minste stappen bij Wikipedia Race, of dichtst bij doelgetal bij Number Duel).
 */
export function computeAutoScoreSuggestions(
  submissions: RoundSubmission[],
  builtInType: string | null | undefined,
  duelTarget?: number | null,
): Record<string, SuggestedScoreResult> {
  const results: Record<string, SuggestedScoreResult> = {}
  if (submissions.length === 0) return results

  const parsed = submissions.map((sub) => ({
    sub,
    meta: parseSubmissionMetrics(sub.content, builtInType, sub.scoreMetric),
  }))

  const ranked = parsed
    .filter((entry) => entry.meta.numericValue !== null)
    .sort((a, b) => {
      const valA = a.meta.numericValue as number
      const valB = b.meta.numericValue as number
      if (builtInType === 'NUMBER_DUEL' && duelTarget !== null && duelTarget !== undefined) {
        return Math.abs(valA - duelTarget) - Math.abs(valB - duelTarget)
      }
      return valA - valB
    })

  if (ranked.length > 0) {
    ranked.forEach((entry, idx) => {
      const pts = RANKING_POINTS_PRESETS[idx] ?? 5
      let note = `Plaats #${idx + 1}`
      if (isReactionRoundType(builtInType)) {
        note = `#${idx + 1} snelste reactie (${entry.meta.numericValue} ms)`
      } else if (builtInType === 'WIKIPEDIA_RACE') {
        note = `#${idx + 1} route (${entry.meta.numericValue} stappen)`
      } else if (builtInType === 'NUMBER_DUEL' && duelTarget !== null && duelTarget !== undefined) {
        const diff = Math.abs((entry.meta.numericValue as number) - duelTarget)
        note = `#${idx + 1} (getal ${entry.meta.numericValue}, verschil ${diff} t.o.v. ${duelTarget})`
      }
      results[entry.sub.id] = {
        submissionId: entry.sub.id,
        suggestedPoints: pts,
        suggestedNote: note,
      }
    })
    return results
  }

  // Fallback: op tijd van inzending (snelste krijgt hoogste suggestie)
  const byTime = [...submissions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  )
  byTime.forEach((sub, idx) => {
    const pts = RANKING_POINTS_PRESETS[idx] ?? 5
    results[sub.id] = {
      submissionId: sub.id,
      suggestedPoints: pts,
      suggestedNote: `Voorstel o.b.v. inzendvolgorde (#${idx + 1})`,
    }
  })

  return results
}
