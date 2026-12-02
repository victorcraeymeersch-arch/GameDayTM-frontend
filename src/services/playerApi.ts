import { ApiError, apiRequest } from '@/services/apiClient'
import {
  buildPlayerRecordDetails,
  fetchPublicOverview,
  normalizeRound,
} from '@/services/publicApi'
import { logout, updateStoredUser } from '@/services/session'
import type {
  ActivityItem,
  GamePreferenceItem,
  LeaderboardPlayer,
  PlayerDashboardData,
  PlayerRoundRecord,
  PointsHistoryPoint,
  Round,
  SecretMissionStatus,
  SocialLinks,
  UpdateProfilePayload,
} from '@/types/gameday'

interface RawPlayerDashboard {
  player?: Partial<PlayerDashboardData['player']>
  user?: Partial<PlayerDashboardData['player']>
  id?: string
  username?: string
  displayName?: string
  email?: string | null
  playerNumber?: number | null
  role?: 'HOST' | 'PLAYER'
  rank?: number
  points?: number
  age?: number | null
  bio?: string | null
  socials?: SocialLinks | null
  gamePreferences?: GamePreferenceItem[] | null
  allowNameChange?: boolean
  pendingDisplayName?: string | null
  secretMission?: string | null
  secretMissionStatus?: SecretMissionStatus
  activeRound?: Round | null
  roundHistory?: PlayerRoundRecord[]
  pointsHistory?: PointsHistoryPoint[]
  standings?: LeaderboardPlayer[]
  leaderboard?: LeaderboardPlayer[]
  recentActivity?: ActivityItem[]
  activities?: ActivityItem[]
  powerups?: PlayerDashboardData['powerups']
}

export async function fetchPlayerDashboard(): Promise<PlayerDashboardData> {
  const [raw, overview] = await Promise.all([
    apiRequest<RawPlayerDashboard | null>('/api/player/me', {
      method: 'GET',
      auth: true,
      timeoutMs: 15_000,
    }),
    fetchPublicOverview().catch(() => null),
  ])

  const safeRaw = raw ?? {}
  const rawPlayer = safeRaw.player ?? safeRaw.user ?? safeRaw
  const activeRound = normalizeRound(safeRaw.activeRound ?? overview?.activeRound ?? null)

  const standings: LeaderboardPlayer[] =
    Array.isArray(safeRaw.standings) && safeRaw.standings.length > 0
      ? safeRaw.standings
      : Array.isArray(safeRaw.leaderboard) && safeRaw.leaderboard.length > 0
        ? safeRaw.leaderboard
        : overview?.leaderboard ?? []

  const playerId = rawPlayer?.id ?? ''
  const matchingLeaderboardEntry = standings.find((p) => p.id === playerId)

  const playerObj: PlayerDashboardData['player'] = {
    id: playerId,
    username: rawPlayer?.username ?? '',
    displayName: rawPlayer?.displayName ?? rawPlayer?.username ?? 'Speler',
    email: rawPlayer?.email ?? null,
    playerNumber: rawPlayer?.playerNumber ?? matchingLeaderboardEntry?.playerNumber ?? null,
    role: rawPlayer?.role ?? 'PLAYER',
    rank: Number(rawPlayer?.rank ?? matchingLeaderboardEntry?.rank ?? 0),
    points: Number(rawPlayer?.points ?? matchingLeaderboardEntry?.points ?? 0),
    age: rawPlayer?.age ?? matchingLeaderboardEntry?.age ?? null,
    bio: rawPlayer?.bio ?? matchingLeaderboardEntry?.bio ?? null,
    socials: rawPlayer?.socials ?? matchingLeaderboardEntry?.socials ?? null,
    gamePreferences: Array.isArray(rawPlayer?.gamePreferences)
      ? rawPlayer.gamePreferences
      : matchingLeaderboardEntry?.gamePreferences ?? [],
    allowNameChange: Boolean(rawPlayer?.allowNameChange),
    pendingDisplayName: rawPlayer?.pendingDisplayName ?? null,
    secretMission: rawPlayer?.secretMission ?? null,
    secretMissionStatus: rawPlayer?.secretMissionStatus ?? 'ACTIVE',
  }

  let roundHistory = Array.isArray(safeRaw.roundHistory) ? safeRaw.roundHistory : []
  let pointsHistory = Array.isArray(safeRaw.pointsHistory) ? safeRaw.pointsHistory : []

  if ((roundHistory.length === 0 || pointsHistory.length === 0) && overview) {
    const fallbackRecord = buildPlayerRecordDetails(
      {
        id: playerObj.id,
        username: playerObj.username,
        displayName: playerObj.displayName,
        playerNumber: playerObj.playerNumber ?? 1,
        rank: playerObj.rank,
        points: playerObj.points,
      },
      overview.rounds,
      overview.activityFeed,
    )
    if (roundHistory.length === 0) roundHistory = fallbackRecord.roundHistory
    if (pointsHistory.length === 0) pointsHistory = fallbackRecord.pointsHistory
  }

  return {
    player: playerObj,
    activeRound,
    roundHistory,
    pointsHistory,
    standings,
    recentActivity: Array.isArray(safeRaw.recentActivity)
      ? safeRaw.recentActivity
      : Array.isArray(safeRaw.activities)
        ? safeRaw.activities
        : overview?.activityFeed ?? [],
    powerups: Array.isArray(safeRaw.powerups) ? safeRaw.powerups : [],
  }
}

export async function updatePlayerProfile(payload: UpdateProfilePayload): Promise<unknown> {
  const candidates: Array<{ path: string; method: 'PATCH' | 'PUT' }> = [
    { path: '/api/player/profile', method: 'PATCH' },
    { path: '/api/player/me', method: 'PATCH' },
    { path: '/api/player/settings', method: 'PUT' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      const res = await apiRequest<{ user?: Record<string, unknown> } | Record<string, unknown>>(
        candidate.path,
        {
          method: candidate.method,
          auth: true,
          body: payload,
        },
      )
      if (payload.displayName) {
        updateStoredUser({
          id: '',
          username: payload.username ?? '',
          displayName: payload.displayName,
          role: 'PLAYER',
        })
      }
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Profiel opslaan is nog niet ondersteund door deze backend.')
}

export async function requestPlayerNameChange(newDisplayName: string): Promise<unknown> {
  const trimmed = newDisplayName.trim()
  const candidates: Array<{ path: string; method: 'POST' | 'PATCH' }> = [
    { path: '/api/player/name-change', method: 'POST' },
    { path: '/api/player/display-name', method: 'PATCH' },
    { path: '/api/player/profile', method: 'PATCH' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      return await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: {
          requestedDisplayName: trimmed,
          displayName: trimmed,
          newDisplayName: trimmed,
        },
      })
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Naamwijziging aanvragen mislukt.')
}

export async function changePlayerPassword(payload: {
  currentPassword?: string
  newPassword: string
}): Promise<unknown> {
  const candidates: Array<{ path: string; method: 'POST' | 'PATCH' | 'PUT' }> = [
    { path: '/api/player/password', method: 'POST' },
    { path: '/api/player/password', method: 'PATCH' },
    { path: '/api/auth/password', method: 'POST' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      return await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: {
          currentPassword: payload.currentPassword || undefined,
          newPassword: payload.newPassword,
          password: payload.newPassword,
        },
      })
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Wachtwoord wijzigen mislukt.')
}

function createRandomNickname(): string {
  const num = Math.floor(1000 + Math.random() * 9000)
  return `Speler#${num}`
}

export async function wipePlayerPersonalData(): Promise<{ nickname: string }> {
  const randomNickname = createRandomNickname()
  const candidates: Array<{ path: string; method: 'POST' | 'DELETE' }> = [
    { path: '/api/player/wipe-data', method: 'POST' },
    { path: '/api/player/personal-data', method: 'DELETE' },
  ]

  for (const candidate of candidates) {
    try {
      await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: { randomNickname, displayName: randomNickname },
      })
      return { nickname: randomNickname }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  // Fallback via profile update
  await updatePlayerProfile({
    displayName: randomNickname,
    age: null,
    bio: '',
    socials: {},
    gamePreferences: [],
  })
  return { nickname: randomNickname }
}

export async function deleteOwnAccount(): Promise<void> {
  const candidates = ['/api/player/me', '/api/auth/me', '/api/player/account']
  let lastError: unknown
  for (const path of candidates) {
    try {
      await apiRequest(path, {
        method: 'DELETE',
        auth: true,
      })
      logout()
      return
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Account verwijderen is niet beschikbaar.')
}
