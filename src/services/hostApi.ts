import { ApiError, apiRequest } from '@/services/apiClient'
import { fetchPublicOverview, normalizeRound } from '@/services/publicApi'
import type {
  ActivityItem,
  AdjustPointsPayload,
  CreatePlayerPayload,
  GradeSubmissionPayload,
  HostPlayerRecord,
  ResetPasswordPayload,
  Round,
  RoundSubmission,
  SendPowerupPayload,
  UpdateMissionPayload,
  UpsertRoundPayload,
} from '@/types/gameday'

export interface HostOverviewData {
  players: HostPlayerRecord[]
  rounds: Round[]
  submissions: RoundSubmission[]
}

const unsupportedHostEndpoints = new Set<string>()
let preferredPasswordRouteIndex: number | null = null
let preferredDeleteRouteIndex: number | null = null
let preferredUndoRouteIndex: number | null = null

export async function adjustPlayerPoints(payload: AdjustPointsPayload): Promise<unknown> {
  return apiRequest('/api/host/points', {
    method: 'POST',
    auth: true,
    body: {
      userId: payload.userId,
      playerId: payload.userId,
      delta: payload.delta,
      points: payload.delta,
      reason: payload.reason.trim(),
      roundId: payload.roundId ?? undefined,
    },
  })
}

export async function sendPowerupOrSabotage(payload: SendPowerupPayload): Promise<unknown> {
  return apiRequest('/api/host/powerups', {
    method: 'POST',
    auth: true,
    body: {
      userId: payload.userId,
      playerId: payload.userId,
      name: payload.name.trim(),
      description: payload.description.trim(),
      isSabotage: payload.isSabotage,
      pointsDelta: payload.pointsDelta ?? 0,
    },
  })
}

export async function fetchHostActivities(): Promise<ActivityItem[]> {
  if (!unsupportedHostEndpoints.has('/api/host/activities')) {
    try {
      const res = await apiRequest<ActivityItem[] | { activities?: ActivityItem[]; activityFeed?: ActivityItem[] } | null>(
        '/api/host/activities',
        {
          method: 'GET',
          auth: true,
          trackHealth: false,
        },
      )
      if (res) {
        const list = Array.isArray(res) ? res : (res.activities ?? res.activityFeed ?? [])
        return [...list].sort(
          (a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0),
        )
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedHostEndpoints.add('/api/host/activities')
      } else {
        throw err
      }
    }
  }

  const overview = await fetchPublicOverview()
  return overview.activityFeed
}

export async function undoHostActivity(activityId?: string): Promise<unknown> {
  if (activityId) {
    const specificUrl = `/api/host/activities/${encodeURIComponent(activityId)}/undo`
    if (!unsupportedHostEndpoints.has(specificUrl)) {
      try {
        return await apiRequest(specificUrl, {
          method: 'POST',
          auth: true,
        })
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
          unsupportedHostEndpoints.add(specificUrl)
        } else {
          throw err
        }
      }
    }
  }

  const candidates: Array<{ path: string; method: 'POST' | 'DELETE' }> = [
    { path: '/api/host/undo', method: 'POST' },
    { path: '/api/host/points/undo', method: 'POST' },
    { path: '/api/host/actions/undo-last', method: 'POST' },
  ]

  const order =
    preferredUndoRouteIndex !== null
      ? [
          preferredUndoRouteIndex,
          ...candidates.map((_, i) => i).filter((i) => i !== preferredUndoRouteIndex),
        ]
      : candidates.map((_, i) => i)

  let lastError: unknown
  for (const idx of order) {
    const candidate = candidates[idx]
    if (!candidate || unsupportedHostEndpoints.has(`${candidate.method}:${candidate.path}`)) continue

    try {
      const res = await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: activityId ? { activityId } : {},
      })
      preferredUndoRouteIndex = idx
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedHostEndpoints.add(`${candidate.method}:${candidate.path}`)
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Undo-actie wordt niet ondersteund door deze backend-versie.')
}

export async function fetchHostRounds(): Promise<Round[]> {
  const res = await apiRequest<Round[] | { rounds?: Round[] } | null>('/api/host/rounds', {
    method: 'GET',
    auth: true,
  })
  if (!res) return []
  const list = Array.isArray(res) ? res : Array.isArray(res.rounds) ? res.rounds : []
  return list.map((r) => normalizeRound(r) as Round)
}

export async function createHostRound(payload: UpsertRoundPayload): Promise<Round> {
  const multiplier = payload.pointsMultiplier ?? payload.multiplier ?? 1
  const rulesText = payload.rules?.trim() || payload.instructions?.trim() || null
  return apiRequest<Round>('/api/host/rounds', {
    method: 'POST',
    auth: true,
    body: {
      ...payload,
      externalUrl: payload.externalUrl?.trim() || null,
      embedUrl: payload.embedUrl?.trim() || null,
      scenarioPrompt: payload.scenarioPrompt?.trim() || null,
      rules: rulesText,
      instructions: rulesText,
      durationSeconds: payload.durationSeconds ?? null,
      pointsMultiplier: multiplier,
      multiplier,
      builtInType: payload.builtInType || 'NONE',
    },
  })
}

export async function updateHostRound(
  roundId: string,
  payload: Partial<UpsertRoundPayload>,
): Promise<Round> {
  const multiplier = payload.pointsMultiplier ?? payload.multiplier
  const rulesText =
    payload.rules !== undefined
      ? payload.rules?.trim() || null
      : payload.instructions !== undefined
        ? payload.instructions?.trim() || null
        : undefined

  return apiRequest<Round>(`/api/host/rounds/${encodeURIComponent(roundId)}`, {
    method: 'PATCH',
    auth: true,
    body: {
      ...payload,
      ...(rulesText !== undefined ? { rules: rulesText, instructions: rulesText } : {}),
      ...(multiplier !== undefined ? { pointsMultiplier: multiplier, multiplier } : {}),
    },
  })
}

export async function fetchRoundSubmissions(roundId: string): Promise<RoundSubmission[]> {
  const res = await apiRequest<RoundSubmission[] | { submissions?: RoundSubmission[] } | null>(
    `/api/host/rounds/${encodeURIComponent(roundId)}/submissions`,
    {
      method: 'GET',
      auth: true,
    },
  )
  if (!res) return []
  return Array.isArray(res) ? res : Array.isArray(res.submissions) ? res.submissions : []
}

export async function gradeSubmission(payload: GradeSubmissionPayload): Promise<RoundSubmission> {
  return apiRequest<RoundSubmission>(
    `/api/host/submissions/${encodeURIComponent(payload.submissionId)}`,
    {
      method: 'PATCH',
      auth: true,
      body: {
        pointsAwarded: payload.pointsAwarded,
        hostNote: payload.hostNote?.trim() || null,
      },
    },
  )
}

export async function fetchHostPlayers(): Promise<HostPlayerRecord[]> {
  const res = await apiRequest<HostPlayerRecord[] | { players?: HostPlayerRecord[] } | null>(
    '/api/host/players',
    {
      method: 'GET',
      auth: true,
    },
  )
  if (!res) return []
  return Array.isArray(res) ? res : Array.isArray(res.players) ? res.players : []
}

export async function createHostPlayer(payload: CreatePlayerPayload): Promise<HostPlayerRecord> {
  return apiRequest<HostPlayerRecord>('/api/host/players', {
    method: 'POST',
    auth: true,
    body: {
      username: payload.username.trim(),
      displayName: payload.displayName.trim(),
      password: payload.password,
      secretMission: payload.secretMission?.trim() || null,
      points: payload.points ?? 0,
    },
  })
}

export async function updatePlayerSecretMission(
  payload: UpdateMissionPayload,
): Promise<HostPlayerRecord> {
  return apiRequest<HostPlayerRecord>(
    `/api/host/players/${encodeURIComponent(payload.userId)}/secret-mission`,
    {
      method: 'PATCH',
      auth: true,
      body: {
        secretMission: payload.secretMission?.trim(),
        secretMissionStatus: payload.secretMissionStatus,
        bonusPoints: payload.bonusPoints ?? 0,
      },
    },
  )
}

export async function resetPlayerPassword(payload: ResetPasswordPayload): Promise<unknown> {
  const encodedId = encodeURIComponent(payload.userId)
  const body = { password: payload.password, newPassword: payload.password }

  const candidates: Array<{ path: string; method: 'POST' | 'PATCH' | 'PUT' }> = [
    { path: `/api/host/players/${encodedId}/reset-password`, method: 'POST' },
    { path: `/api/host/players/${encodedId}/password`, method: 'PATCH' },
    { path: `/api/host/players/${encodedId}/password`, method: 'PUT' },
    { path: `/api/host/players/${encodedId}`, method: 'PATCH' },
  ]

  const order =
    preferredPasswordRouteIndex !== null
      ? [
          preferredPasswordRouteIndex,
          ...candidates.map((_, i) => i).filter((i) => i !== preferredPasswordRouteIndex),
        ]
      : candidates.map((_, i) => i)

  let lastError: unknown
  for (const idx of order) {
    const candidate = candidates[idx]
    if (!candidate) continue
    try {
      const res = await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body,
      })
      preferredPasswordRouteIndex = idx
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Wachtwoord resetten niet beschikbaar.')
}

export async function deleteHostPlayer(userId: string): Promise<void> {
  const encodedId = encodeURIComponent(userId)
  const candidates = [`/api/host/players/${encodedId}`, `/api/host/users/${encodedId}`]

  const order =
    preferredDeleteRouteIndex !== null
      ? [
          preferredDeleteRouteIndex,
          ...candidates.map((_, i) => i).filter((i) => i !== preferredDeleteRouteIndex),
        ]
      : candidates.map((_, i) => i)

  let lastError: unknown
  for (const idx of order) {
    const path = candidates[idx]
    if (!path) continue
    try {
      await apiRequest(path, {
        method: 'DELETE',
        auth: true,
      })
      preferredDeleteRouteIndex = idx
      return
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Speler verwijderen mislukt.')
}
