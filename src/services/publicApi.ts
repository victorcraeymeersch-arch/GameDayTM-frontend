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

function normalizeLeaderboard(players: LeaderboardPlayer[]): LeaderboardPlayer[] {
  const sorted = [...players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    return (b.monopolyCash ?? 0) - (a.monopolyCash ?? 0)
  })

  return sorted.map((player, index) => ({
    ...player,
    rank: player.rank && player.rank > 0 ? player.rank : index + 1,
    points: Number(player.points ?? 0),
    monopolyCash: Number(player.monopolyCash ?? 0),
    activePowerups: player.activePowerups ?? [],
  }))
}

function normalizeActivity(items: ActivityItem[]): ActivityItem[] {
  return [...items]
    .map((item) => ({
      ...item,
      type: item.type ?? (item.isSabotage ? 'SABOTAGE' : 'POINTS'),
      message: item.message ?? item.title ?? '',
    }))
    .sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0
      const timeB = new Date(b.createdAt).getTime() || 0
      return timeB - timeA
    })
}

export async function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  const raw = await apiRequest<RawOverview>('/api/public/overview', {
    method: 'GET',
    auth: false,
    timeoutMs: 10_000,
  })

  const rawPlayers = raw.leaderboard ?? raw.players ?? []
  const rawFeed = raw.activityFeed ?? raw.activities ?? raw.feed ?? raw.events ?? []
  const rounds = raw.rounds ?? ([] as Round[])
  const activeRound =
    raw.activeRound ?? rounds.find((round) => round.status === 'ACTIVE') ?? null

  return {
    activeRound,
    rounds,
    leaderboard: normalizeLeaderboard(rawPlayers),
    activityFeed: normalizeActivity(rawFeed),
    serverTime: raw.serverTime,
  }
}
