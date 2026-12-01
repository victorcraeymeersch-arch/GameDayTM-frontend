import { apiRequest } from '@/services/apiClient'
import type {
  ActivityItem,
  LeaderboardPlayer,
  PublicOverviewResponse,
  Round,
} from '@/types/gameday'

type RawOverview = Partial<PublicOverviewResponse> & {
  players?: LeaderboardPlayer[]
  activities?: ActivityItem[]
  feed?: ActivityItem[]
  events?: ActivityItem[]
}

function normalizeLeaderboard(players: unknown): LeaderboardPlayer[] {
  if (!Array.isArray(players)) return []
  const sorted = [...(players as LeaderboardPlayer[])].sort((a, b) => {
    const ptsDiff = Number(b?.points ?? 0) - Number(a?.points ?? 0)
    if (ptsDiff !== 0) return ptsDiff
    return Number(b?.monopolyCash ?? 0) - Number(a?.monopolyCash ?? 0)
  })

  return sorted.map((player, index) => ({
    ...player,
    rank: player?.rank && player.rank > 0 ? player.rank : index + 1,
    points: Number(player?.points ?? 0),
    monopolyCash: Number(player?.monopolyCash ?? 0),
    activePowerups: Array.isArray(player?.activePowerups) ? player.activePowerups : [],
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

  return {
    activeRound,
    rounds,
    leaderboard: normalizeLeaderboard(rawPlayers),
    activityFeed: normalizeActivity(rawFeed),
    serverTime: safeRaw.serverTime,
  }
}
