import { apiRequest } from '@/services/apiClient'
import type {
  ActivityItem,
  PlayerDashboardData,
  Round,
  RoundSubmission,
  SecretMissionStatus,
} from '@/types/gameday'

interface RawPlayerDashboard {
  player?: Partial<PlayerDashboardData['player']>
  user?: Partial<PlayerDashboardData['player']>
  id?: string
  username?: string
  displayName?: string
  role?: 'HOST' | 'PLAYER'
  rank?: number
  points?: number
  monopolyCash?: number
  secretMission?: string | null
  secretMissionStatus?: SecretMissionStatus
  activeRound?: Round | null
  mySubmission?: RoundSubmission | null
  submission?: RoundSubmission | null
  recentActivity?: ActivityItem[]
  activities?: ActivityItem[]
  powerups?: PlayerDashboardData['powerups']
}

export async function fetchPlayerDashboard(): Promise<PlayerDashboardData> {
  const raw = await apiRequest<RawPlayerDashboard>('/api/player/me', {
    method: 'GET',
    auth: true,
    timeoutMs: 15_000,
  })

  const rawPlayer = raw.player ?? raw.user ?? raw

  return {
    player: {
      id: rawPlayer.id ?? '',
      username: rawPlayer.username ?? '',
      displayName: rawPlayer.displayName ?? rawPlayer.username ?? 'Speler',
      role: rawPlayer.role ?? 'PLAYER',
      rank: Number(rawPlayer.rank ?? 0),
      points: Number(rawPlayer.points ?? 0),
      monopolyCash: Number(rawPlayer.monopolyCash ?? 0),
      secretMission: rawPlayer.secretMission ?? null,
      secretMissionStatus: rawPlayer.secretMissionStatus ?? 'ACTIVE',
    },
    activeRound: raw.activeRound ?? null,
    mySubmission: raw.mySubmission ?? raw.submission ?? null,
    recentActivity: raw.recentActivity ?? raw.activities ?? [],
    powerups: raw.powerups ?? [],
  }
}

export async function submitRoundEntry(payload: {
  roundId: string
  content: string
}): Promise<RoundSubmission> {
  return apiRequest<RoundSubmission>('/api/player/submissions', {
    method: 'POST',
    auth: true,
    body: {
      roundId: payload.roundId,
      content: payload.content.trim(),
    },
  })
}
