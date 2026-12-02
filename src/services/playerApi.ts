import { ApiError, apiRequest } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import {
  buildPlayerRecordDetails,
  deriveRoundRecordsFromHistory,
  fetchPublicOverview,
  normalizeLeaderboard,
  normalizeRound,
  normalizeRoundHistory,
  normalizeScoreHistory,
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
import { resolvePointsValue } from '@/utils/formatters'

interface RawPlayerDashboard {
  player?: Partial<PlayerDashboardData['player']> & {
    scoreHistory?: PointsHistoryPoint[]
    pointsHistory?: PointsHistoryPoint[]
    roundHistory?: PlayerRoundRecord[]
  }
  user?: Partial<PlayerDashboardData['player']> & {
    scoreHistory?: PointsHistoryPoint[]
    pointsHistory?: PointsHistoryPoint[]
    roundHistory?: PlayerRoundRecord[]
  }
  id?: string
  username?: string
  displayName?: string
  email?: string | null
  playerNumber?: number | null
  role?: 'HOST' | 'PLAYER'
  rank?: number
  points?: number
  totalPoints?: number
  score?: number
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
  rounds?: PlayerRoundRecord[]
  pointsHistory?: PointsHistoryPoint[]
  scoreHistory?: PointsHistoryPoint[]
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
    fetchPublicOverview().catch((err) => {
      if (!(err instanceof ApiError && err.isSessionExpired)) {
        reportError(err, {
          category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
          context: 'Algemene stand ophalen voor SpelersDashboard',
          endpoint: '/api/public/overview',
          showBanner: false,
        })
      }
      return null
    }),
  ])

  const safeRaw = raw ?? {}
  const rawPlayer = safeRaw.player ?? safeRaw.user ?? safeRaw
  const activeRound = normalizeRound(safeRaw.activeRound ?? overview?.activeRound ?? null)

  const rawStandings =
    Array.isArray(safeRaw.standings) && safeRaw.standings.length > 0
      ? safeRaw.standings
      : Array.isArray(safeRaw.leaderboard) && safeRaw.leaderboard.length > 0
        ? safeRaw.leaderboard
        : overview?.leaderboard ?? []

  const standings = normalizeLeaderboard(rawStandings)

  const playerId = rawPlayer?.id ?? ''
  const matchingLeaderboardEntry =
    standings.find((p) => p.id === playerId) ??
    overview?.leaderboard.find((p) => p.id === playerId)

  const resolvedPoints = resolvePointsValue(
    rawPlayer,
    matchingLeaderboardEntry?.points ?? resolvePointsValue(safeRaw, 0),
  )
  const resolvedRank =
    matchingLeaderboardEntry?.rank && matchingLeaderboardEntry.rank > 0
      ? matchingLeaderboardEntry.rank
      : Number(rawPlayer?.rank ?? 0)

  const playerObj: PlayerDashboardData['player'] = {
    id: playerId,
    username: rawPlayer?.username ?? '',
    displayName: rawPlayer?.displayName ?? rawPlayer?.username ?? 'Speler',
    email: rawPlayer?.email ?? null,
    playerNumber: rawPlayer?.playerNumber ?? matchingLeaderboardEntry?.playerNumber ?? null,
    role: rawPlayer?.role ?? 'PLAYER',
    rank: resolvedRank,
    points: resolvedPoints,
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

  let pointsHistory = normalizeScoreHistory(
    safeRaw.scoreHistory ??
      safeRaw.pointsHistory ??
      rawPlayer?.scoreHistory ??
      rawPlayer?.pointsHistory ??
      matchingLeaderboardEntry?.scoreHistory ??
      matchingLeaderboardEntry?.pointsHistory,
  )
  let roundHistory = normalizeRoundHistory(
    safeRaw.roundHistory ??
      safeRaw.rounds ??
      rawPlayer?.roundHistory ??
      matchingLeaderboardEntry?.roundHistory,
  )

  const recentActivity = Array.isArray(safeRaw.recentActivity)
    ? safeRaw.recentActivity
    : Array.isArray(safeRaw.activities)
      ? safeRaw.activities
      : overview?.activityFeed ?? []

  if (roundHistory.length === 0 || pointsHistory.length === 0) {
    const fallbackRecord = buildPlayerRecordDetails(
      {
        id: playerObj.id,
        username: playerObj.username,
        displayName: playerObj.displayName,
        playerNumber: playerObj.playerNumber ?? 1,
        rank: playerObj.rank,
        points: playerObj.points,
        scoreHistory: pointsHistory,
        pointsHistory,
        roundHistory,
      },
      overview?.rounds ?? [],
      overview?.activityFeed ?? recentActivity,
    )
    if (pointsHistory.length === 0) pointsHistory = fallbackRecord.pointsHistory
    if (roundHistory.length === 0) {
      roundHistory =
        fallbackRecord.roundHistory.length > 0
          ? fallbackRecord.roundHistory
          : deriveRoundRecordsFromHistory(pointsHistory)
    }
  }

  return {
    player: playerObj,
    activeRound,
    roundHistory,
    pointsHistory,
    scoreHistory: pointsHistory,
    standings,
    recentActivity,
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
          logError: false,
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
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Profiel opslaan',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error
      ? lastError
      : new Error('Profiel opslaan is nog niet ondersteund door deze backend.')
  reportError(finalErr, {
    category: 'API',
    context: 'Profiel opslaan',
    endpoint: '/api/player/profile',
    showBanner: false,
  })
  throw finalErr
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
        logError: false,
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
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Naamwijziging aanvragen',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Naamwijziging aanvragen mislukt.')
  reportError(finalErr, {
    category: 'API',
    context: 'Naamwijziging aanvragen',
    endpoint: '/api/player/name-change',
    showBanner: false,
  })
  throw finalErr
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
        logError: false,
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
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Wachtwoord wijzigen',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Wachtwoord wijzigen mislukt.')
  reportError(finalErr, {
    category: 'API',
    context: 'Wachtwoord wijzigen',
    endpoint: '/api/player/password',
    showBanner: false,
  })
  throw finalErr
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
        logError: false,
        body: { randomNickname, displayName: randomNickname },
      })
      return { nickname: randomNickname }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Persoonlijke data wissen',
        endpoint: candidate.path,
        showBanner: false,
      })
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
        logError: false,
      })
      logout()
      return
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Account verwijderen',
        endpoint: path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Account verwijderen is niet beschikbaar.')
  reportError(finalErr, {
    category: 'API',
    context: 'Account verwijderen',
    endpoint: '/api/player/me',
    showBanner: false,
  })
  throw finalErr
}
