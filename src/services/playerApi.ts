import { apiRequest } from '@/services/apiClient'
import { normalizeRound } from '@/services/publicApi'
import type {
  ActivityItem,
  PlayerDashboardData,
  Round,
  RoundStandingEntry,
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
  secretMission?: string | null
  secretMissionStatus?: SecretMissionStatus
  activeRound?: Round | null
  mySubmission?: RoundSubmission | null
  submission?: RoundSubmission | null
  roundStandings?: RoundStandingEntry[]
  roundLeaderboard?: RoundStandingEntry[]
  recentActivity?: ActivityItem[]
  activities?: ActivityItem[]
  powerups?: PlayerDashboardData['powerups']
  submissionCount?: number | null
  totalPlayers?: number | null
}

export async function fetchPlayerDashboard(): Promise<PlayerDashboardData> {
  const raw = await apiRequest<RawPlayerDashboard | null>('/api/player/me', {
    method: 'GET',
    auth: true,
    timeoutMs: 15_000,
  })

  const safeRaw = raw ?? {}
  const rawPlayer = safeRaw.player ?? safeRaw.user ?? safeRaw
  const activeRound = normalizeRound(safeRaw.activeRound ?? null)
  const rawStandings = safeRaw.roundStandings ?? safeRaw.roundLeaderboard ?? []

  return {
    player: {
      id: rawPlayer?.id ?? '',
      username: rawPlayer?.username ?? '',
      displayName: rawPlayer?.displayName ?? rawPlayer?.username ?? 'Speler',
      role: rawPlayer?.role ?? 'PLAYER',
      rank: Number(rawPlayer?.rank ?? 0),
      points: Number(rawPlayer?.points ?? 0),
      secretMission: rawPlayer?.secretMission ?? null,
      secretMissionStatus: rawPlayer?.secretMissionStatus ?? 'ACTIVE',
    },
    activeRound,
    mySubmission: safeRaw.mySubmission ?? safeRaw.submission ?? null,
    roundStandings: Array.isArray(rawStandings) ? rawStandings : [],
    recentActivity: Array.isArray(safeRaw.recentActivity)
      ? safeRaw.recentActivity
      : Array.isArray(safeRaw.activities)
        ? safeRaw.activities
        : [],
    powerups: Array.isArray(safeRaw.powerups) ? safeRaw.powerups : [],
    submissionCount: safeRaw.submissionCount ?? activeRound?.submissionCount ?? null,
    totalPlayers: safeRaw.totalPlayers ?? activeRound?.totalPlayers ?? null,
  }
}

export async function submitRoundEntry(payload: {
  roundId: string
  content: string
  scoreMetric?: number | null
}): Promise<RoundSubmission> {
  return apiRequest<RoundSubmission>('/api/player/submissions', {
    method: 'POST',
    auth: true,
    body: {
      roundId: payload.roundId,
      content: payload.content.trim(),
      scoreMetric: payload.scoreMetric ?? undefined,
    },
  })
}
