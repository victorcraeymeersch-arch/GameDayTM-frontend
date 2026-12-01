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

function normalizeLeaderboard(players: unknown): LeaderboardPlayer[] {
  if (!Array.isArray(players)) return []
  const sorted = [...(players as LeaderboardPlayer[])].sort((a, b) => {
    return Number(b?.points ?? 0) - Number(a?.points ?? 0)
  })

  return sorted.map((player, index) => ({
    ...player,
    rank: player?.rank && player.rank > 0 ? player.rank : index + 1,
    points: Number(player?.points ?? 0),
    previousRank: player?.previousRank ?? null,
    trendDelta: player?.trendDelta ?? null,
    roundPoints: player?.roundPoints ?? null,
    activePowerups: Array.isArray(player?.activePowerups) ? player.activePowerups : [],
  }))
}

function normalizeRoundStandings(standings: unknown): RoundStandingEntry[] {
  if (!Array.isArray(standings)) return []
  const sorted = [...(standings as RoundStandingEntry[])].sort((a, b) => {
    return Number(b?.score ?? 0) - Number(a?.score ?? 0)
  })
  return sorted.map((entry, idx) => ({
    ...entry,
    rank: entry?.rank && entry.rank > 0 ? entry.rank : idx + 1,
    score: Number(entry?.score ?? 0),
  }))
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
  const rounds = Array.isArray(safeRaw.rounds) ? (safeRaw.rounds as Round[]) : []
  const activeRound =
    safeRaw.activeRound ?? rounds.find((round) => round.status === 'ACTIVE') ?? null
  const rawRoundStandings =
    safeRaw.roundStandings ?? safeRaw.roundLeaderboard ?? safeRaw.activeRoundStandings ?? []

  return {
    activeRound,
    rounds,
    leaderboard: normalizeLeaderboard(rawPlayers),
    roundStandings: normalizeRoundStandings(rawRoundStandings),
    activityFeed: normalizeActivity(rawFeed),
    serverTime: safeRaw.serverTime,
  }
}

interface RawGameDetail {
  round?: Round | null
  activeRound?: Round | null
  rounds?: Round[]
  standings?: RoundStandingEntry[]
  roundStandings?: RoundStandingEntry[]
  leaderboard?: LeaderboardPlayer[]
  players?: LeaderboardPlayer[]
  publicSubmissions?: RoundSubmission[]
  submissions?: RoundSubmission[]
  activityFeed?: ActivityItem[]
  activities?: ActivityItem[]
}

export async function fetchPublicGameDetail(roundId?: string): Promise<PublicGameDetailResponse> {
  const endpoint = roundId
    ? `/api/public/rounds/${encodeURIComponent(roundId)}`
    : '/api/public/game'

  try {
    const raw = await apiRequest<RawGameDetail | null>(endpoint, {
      method: 'GET',
      auth: false,
      timeoutMs: 10_000,
      trackHealth: false,
    })

    if (raw) {
      const rounds = Array.isArray(raw.rounds) ? raw.rounds : []
      const byId = roundId ? rounds.find((r) => r.id === roundId) : undefined
      const round =
        raw.round ??
        raw.activeRound ??
        byId ??
        rounds.find((r) => r.status === 'ACTIVE') ??
        null

      return {
        round,
        rounds,
        standings: normalizeRoundStandings(raw.standings ?? raw.roundStandings ?? []),
        leaderboard: normalizeLeaderboard(raw.leaderboard ?? raw.players ?? []),
        publicSubmissions: Array.isArray(raw.publicSubmissions)
          ? raw.publicSubmissions
          : Array.isArray(raw.submissions)
            ? raw.submissions
            : [],
        activityFeed: normalizeActivity(raw.activityFeed ?? raw.activities ?? []),
      }
    }
  } catch (err) {
    if (err instanceof ApiError && err.status !== 404 && err.status !== 405) {
      throw err
    }
  }

  // Nette fallback op /api/public/overview zodat de publieke game-view altijd werkt
  const overview = await fetchPublicOverview()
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
          item.type === 'SABOTAGE',
      )
    : overview.activityFeed

  return {
    round: targetRound,
    rounds,
    standings: overview.roundStandings,
    leaderboard: overview.leaderboard,
    publicSubmissions: [],
    activityFeed: filteredFeed,
  }
}
