import { ApiError, apiRequest } from '@/services/apiClient'
import type {
  ActivityItem,
  LeaderboardPlayer,
  PublicGameDetailResponse,
  PublicOverviewResponse,
  Round,
  RoundStandingEntry,
  RoundSubmission,
} from '@/types/gameday'

type RawOverview = Partial<PublicOverviewResponse> & {
  players?: LeaderboardPlayer[]
  roundLeaderboard?: RoundStandingEntry[]
  activeRoundStandings?: RoundStandingEntry[]
  activities?: ActivityItem[]
  feed?: ActivityItem[]
  events?: ActivityItem[]
}

const unsupportedPublicEndpoints = new Set<string>()
let resolvedPublicGameMode: 'active-live' | 'game' | 'overview-only' | null = null

export function normalizeRound(rawRound: Round | null | undefined): Round | null {
  if (!rawRound) return null
  const multiplier = rawRound.pointsMultiplier ?? rawRound.multiplier ?? null
  return {
    ...rawRound,
    rules: rawRound.rules ?? rawRound.instructions ?? null,
    instructions: rawRound.instructions ?? rawRound.rules ?? null,
    pointsMultiplier: multiplier,
    multiplier,
    remainingSeconds:
      rawRound.remainingSeconds !== undefined && rawRound.remainingSeconds !== null
        ? Number(rawRound.remainingSeconds)
        : null,
    submissionCount:
      rawRound.submissionCount ?? rawRound.submittedCount ?? null,
    totalPlayers:
      rawRound.totalPlayers ?? rawRound.participantCount ?? null,
  }
}

function normalizeLeaderboard(players: unknown): LeaderboardPlayer[] {
  if (!Array.isArray(players)) return []
  const sorted = [...(players as LeaderboardPlayer[])].sort((a, b) => {
    return Number(b?.points ?? 0) - Number(a?.points ?? 0)
  })

  return sorted.map((player, index) => {
    const roundPts = player?.activeRoundPoints ?? player?.roundPoints ?? null
    return {
      ...player,
      rank: player?.rank && player.rank > 0 ? player.rank : index + 1,
      points: Number(player?.points ?? 0),
      previousRank: player?.previousRank ?? null,
      trendDelta: player?.trendDelta ?? null,
      roundPoints: roundPts,
      activeRoundPoints: roundPts,
      activePowerups: Array.isArray(player?.activePowerups) ? player.activePowerups : [],
    }
  })
}

function normalizeRoundStandings(standings: unknown): RoundStandingEntry[] {
  if (!Array.isArray(standings)) return []
  const sorted = [...(standings as RoundStandingEntry[])].sort((a, b) => {
    const scoreA = Number(a?.score ?? a?.activeRoundPoints ?? 0)
    const scoreB = Number(b?.score ?? b?.activeRoundPoints ?? 0)
    return scoreB - scoreA
  })
  return sorted.map((entry, idx) => {
    const score = Number(entry?.score ?? entry?.activeRoundPoints ?? 0)
    return {
      ...entry,
      rank: entry?.rank && entry.rank > 0 ? entry.rank : idx + 1,
      score,
      activeRoundPoints: entry?.activeRoundPoints ?? score,
    }
  })
}

function normalizeActivity(items: unknown): ActivityItem[] {
  if (!Array.isArray(items)) return []
  return [...(items as ActivityItem[])]
    .map((item) => ({
      ...item,
      type: item?.type ?? (item?.isSabotage ? 'SABOTAGE' : 'POINTS'),
      message: item?.message ?? item?.title ?? '',
    }))
    .sort((a, b) => {
      const timeA = new Date(a?.createdAt).getTime() || 0
      const timeB = new Date(b?.createdAt).getTime() || 0
      return timeB - timeA
    })
}

export async function checkBackendHealth(): Promise<{ status?: string; ok?: boolean }> {
  return apiRequest<{ status?: string; ok?: boolean }>('/api/health', {
    method: 'GET',
    auth: false,
    timeoutMs: 12_000,
  })
}

export async function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  const raw = await apiRequest<RawOverview | null>('/api/public/overview', {
    method: 'GET',
    auth: false,
    timeoutMs: 10_000,
  })

  const safeRaw = raw ?? {}
  const rawPlayers = safeRaw.leaderboard ?? safeRaw.players ?? []
  const rawFeed =
    safeRaw.activityFeed ?? safeRaw.activities ?? safeRaw.feed ?? safeRaw.events ?? []
  const rounds = Array.isArray(safeRaw.rounds)
    ? (safeRaw.rounds as Round[]).map((r) => normalizeRound(r) as Round)
    : []
  const activeRound = normalizeRound(
    safeRaw.activeRound ?? rounds.find((round) => round.status === 'ACTIVE') ?? null,
  )
  const rawRoundStandings =
    safeRaw.roundStandings ?? safeRaw.roundLeaderboard ?? safeRaw.activeRoundStandings ?? []

  return {
    activeRound,
    rounds,
    leaderboard: normalizeLeaderboard(rawPlayers),
    roundStandings: normalizeRoundStandings(rawRoundStandings),
    activityFeed: normalizeActivity(rawFeed),
    submissionCount: safeRaw.submissionCount ?? activeRound?.submissionCount ?? null,
    totalPlayers: safeRaw.totalPlayers ?? activeRound?.totalPlayers ?? null,
    serverTime: safeRaw.serverTime,
  }
}

interface RawGameDetail {
  round?: Round | null
  activeRound?: Round | null
  rounds?: Round[]
  standings?: RoundStandingEntry[]
  roundStandings?: RoundStandingEntry[]
  roundLeaderboard?: RoundStandingEntry[]
  leaderboard?: LeaderboardPlayer[]
  players?: LeaderboardPlayer[]
  publicSubmissions?: RoundSubmission[]
  submissions?: RoundSubmission[]
  activityFeed?: ActivityItem[]
  activities?: ActivityItem[]
  submissionCount?: number | null
  submittedCount?: number | null
  totalPlayers?: number | null
  participantCount?: number | null
}

function buildOverviewFallback(
  overview: PublicOverviewResponse,
  roundId?: string,
): PublicGameDetailResponse {
  const rounds = overview.rounds ?? []
  const targetRound = roundId
    ? rounds.find((r) => r.id === roundId) ??
      (overview.activeRound?.id === roundId ? overview.activeRound : null)
    : overview.activeRound ?? rounds.find((r) => r.status === 'ACTIVE') ?? rounds[0] ?? null

  const filteredFeed = targetRound
    ? overview.activityFeed.filter(
        (item) =>
          item.roundId === targetRound.id ||
          (item.roundTitle && item.roundTitle === targetRound.title) ||
          item.type === 'POINTS' ||
          item.type === 'POWERUP' ||
          item.type === 'SABOTAGE' ||
          item.type === 'SUBMISSION',
      )
    : overview.activityFeed

  return {
    round: targetRound,
    rounds,
    standings: overview.roundStandings,
    leaderboard: overview.leaderboard,
    publicSubmissions: [],
    activityFeed: filteredFeed,
    submissionCount: overview.submissionCount ?? targetRound?.submissionCount ?? null,
    totalPlayers: overview.totalPlayers ?? targetRound?.totalPlayers ?? null,
  }
}

export async function fetchPublicGameDetail(roundId?: string): Promise<PublicGameDetailResponse> {
  if (!roundId && resolvedPublicGameMode === 'overview-only') {
    const overview = await fetchPublicOverview()
    return buildOverviewFallback(overview)
  }

  const candidates: Array<{ key: string; url: string }> = roundId
    ? [
        {
          key: `round-live:${roundId}`,
          url: `/api/public/rounds/${encodeURIComponent(roundId)}/live`,
        },
        {
          key: `round:${roundId}`,
          url: `/api/public/rounds/${encodeURIComponent(roundId)}`,
        },
      ]
    : [
        ...(resolvedPublicGameMode !== 'game'
          ? [{ key: 'active-live', url: '/api/public/rounds/active/live' }]
          : []),
        ...(resolvedPublicGameMode !== 'active-live'
          ? [{ key: 'game', url: '/api/public/game' }]
          : []),
      ]

  for (const candidate of candidates) {
    if (unsupportedPublicEndpoints.has(candidate.url)) continue

    try {
      const raw = await apiRequest<RawGameDetail | null>(candidate.url, {
        method: 'GET',
        auth: false,
        timeoutMs: 10_000,
        trackHealth: false,
      })

      if (raw) {
        if (!roundId) {
          resolvedPublicGameMode = candidate.key === 'active-live' ? 'active-live' : 'game'
        }

        const rounds = Array.isArray(raw.rounds)
          ? raw.rounds.map((r) => normalizeRound(r) as Round)
          : []
        const byId = roundId ? rounds.find((r) => r.id === roundId) : undefined
        const round = normalizeRound(
          raw.round ??
            raw.activeRound ??
            byId ??
            rounds.find((r) => r.status === 'ACTIVE') ??
            null,
        )

        const publicSubmissions = Array.isArray(raw.publicSubmissions)
          ? raw.publicSubmissions
          : Array.isArray(raw.submissions)
            ? raw.submissions
            : []

        return {
          round,
          rounds,
          standings: normalizeRoundStandings(
            raw.standings ?? raw.roundStandings ?? raw.roundLeaderboard ?? [],
          ),
          leaderboard: normalizeLeaderboard(raw.leaderboard ?? raw.players ?? []),
          publicSubmissions,
          activityFeed: normalizeActivity(raw.activityFeed ?? raw.activities ?? []),
          submissionCount:
            raw.submissionCount ??
            raw.submittedCount ??
            round?.submissionCount ??
            (publicSubmissions.length > 0 ? publicSubmissions.length : null),
          totalPlayers:
            raw.totalPlayers ?? raw.participantCount ?? round?.totalPlayers ?? null,
        }
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedPublicEndpoints.add(candidate.url)
        continue
      }
      throw err
    }
  }

  if (!roundId) {
    resolvedPublicGameMode = 'overview-only'
  }
  const overview = await fetchPublicOverview()
  return buildOverviewFallback(overview, roundId)
}
