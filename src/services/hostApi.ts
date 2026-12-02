import { DEFAULT_GAME_TEMPLATES } from '@/config/gameModules'
import { ApiError, apiRequest } from '@/services/apiClient'
import { fetchPublicOverview, normalizeRound } from '@/services/publicApi'
import type {
  ActivityItem,
  AdjustPointsPayload,
  GameTemplate,
  HostPlayerRecord,
  InvitePlayerPayload,
  InvitePlayerResponse,
  NameChangeRequest,
  ResetPasswordPayload,
  Round,
  UpdateMissionPayload,
  UpsertRoundPayload,
  UpsertTemplatePayload,
} from '@/types/gameday'

const unsupportedHostEndpoints = new Set<string>()
let preferredPasswordRouteIndex: number | null = null
let preferredDeleteRouteIndex: number | null = null
let preferredUndoRouteIndex: number | null = null
let templatesBackendUnsupported = false
let nameRequestsBackendUnsupported = false

const LOCAL_TEMPLATES_KEY = 'gameday_host_templates_v1'

function readLocalTemplates(): GameTemplate[] {
  try {
    const raw = localStorage.getItem(LOCAL_TEMPLATES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as GameTemplate[]
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    // ignore storage errors
  }
  const seeded = DEFAULT_GAME_TEMPLATES.map((t) => ({ ...t }))
  writeLocalTemplates(seeded)
  return seeded
}

function writeLocalTemplates(list: GameTemplate[]): void {
  try {
    localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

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

export async function awardRoundPointsBatch(
  roundId: string,
  entries: Array<{ userId: string; delta: number; reason?: string }>,
): Promise<void> {
  const nonZero = entries.filter((e) => e.delta !== 0)
  if (nonZero.length === 0) return

  const batchPath = `/api/host/rounds/${encodeURIComponent(roundId)}/points`
  if (!unsupportedHostEndpoints.has(batchPath)) {
    try {
      await apiRequest(batchPath, {
        method: 'POST',
        auth: true,
        body: { entries: nonZero },
      })
      return
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedHostEndpoints.add(batchPath)
      } else {
        throw err
      }
    }
  }

  for (const entry of nonZero) {
    await adjustPlayerPoints({
      userId: entry.userId,
      delta: entry.delta,
      reason: entry.reason?.trim() || 'Punten in game',
      roundId,
    })
  }
}

export async function fetchHostActivities(): Promise<ActivityItem[]> {
  if (!unsupportedHostEndpoints.has('/api/host/activities')) {
    try {
      const res = await apiRequest<
        ActivityItem[] | { activities?: ActivityItem[]; activityFeed?: ActivityItem[] } | null
      >('/api/host/activities', {
        method: 'GET',
        auth: true,
        trackHealth: false,
      })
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
  const cleanGameUrl = payload.gameUrl?.trim() || payload.externalUrl?.trim() || null

  const raw = await apiRequest<Round>('/api/host/rounds', {
    method: 'POST',
    auth: true,
    body: {
      ...payload,
      gameUrl: cleanGameUrl,
      externalUrl: cleanGameUrl,
      lobbyUrl: payload.lobbyUrl?.trim() || null,
      roomCode: payload.roomCode?.trim() || null,
      rules: rulesText,
      instructions: rulesText,
      pointsDistribution: payload.pointsDistribution?.trim() || null,
      participantIds: Array.isArray(payload.participantIds) ? payload.participantIds : [],
      durationSeconds: payload.durationSeconds ?? null,
      pointsMultiplier: multiplier,
      multiplier,
    },
  })
  return normalizeRound(raw) as Round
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
  const cleanGameUrl =
    payload.gameUrl !== undefined
      ? payload.gameUrl?.trim() || null
      : payload.externalUrl !== undefined
        ? payload.externalUrl?.trim() || null
        : undefined

  const raw = await apiRequest<Round>(`/api/host/rounds/${encodeURIComponent(roundId)}`, {
    method: 'PATCH',
    auth: true,
    body: {
      ...payload,
      ...(cleanGameUrl !== undefined ? { gameUrl: cleanGameUrl, externalUrl: cleanGameUrl } : {}),
      ...(payload.lobbyUrl !== undefined ? { lobbyUrl: payload.lobbyUrl?.trim() || null } : {}),
      ...(payload.roomCode !== undefined ? { roomCode: payload.roomCode?.trim() || null } : {}),
      ...(rulesText !== undefined ? { rules: rulesText, instructions: rulesText } : {}),
      ...(multiplier !== undefined ? { pointsMultiplier: multiplier, multiplier } : {}),
    },
  })
  return normalizeRound(raw) as Round
}

export async function finishHostRound(roundId: string): Promise<Round> {
  const finishUrl = `/api/host/rounds/${encodeURIComponent(roundId)}/finish`
  if (!unsupportedHostEndpoints.has(finishUrl)) {
    try {
      const raw = await apiRequest<Round>(finishUrl, {
        method: 'POST',
        auth: true,
      })
      return normalizeRound(raw) as Round
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedHostEndpoints.add(finishUrl)
      } else {
        throw err
      }
    }
  }

  return updateHostRound(roundId, { status: 'FINISHED' })
}

/* ==================== Templates Database (met localStorage fallback) ==================== */

export async function fetchGameTemplates(): Promise<GameTemplate[]> {
  if (!templatesBackendUnsupported) {
    try {
      const res = await apiRequest<GameTemplate[] | { templates?: GameTemplate[] } | null>(
        '/api/host/templates',
        {
          method: 'GET',
          auth: true,
          trackHealth: false,
        },
      )
      if (res) {
        const list = Array.isArray(res) ? res : (res.templates ?? [])
        writeLocalTemplates(list)
        return list
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        templatesBackendUnsupported = true
      }
    }
  }
  return readLocalTemplates()
}

export async function createGameTemplate(payload: UpsertTemplatePayload): Promise<GameTemplate> {
  if (!templatesBackendUnsupported) {
    try {
      const created = await apiRequest<GameTemplate>('/api/host/templates', {
        method: 'POST',
        auth: true,
        trackHealth: false,
        body: payload,
      })
      const current = readLocalTemplates()
      writeLocalTemplates([created, ...current])
      return created
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        templatesBackendUnsupported = true
      } else {
        throw err
      }
    }
  }

  const localCreated: GameTemplate = {
    id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: payload.title.trim(),
    category: payload.category,
    description: payload.description.trim(),
    rules: payload.rules?.trim() || null,
    gameUrl: payload.gameUrl?.trim() || null,
    pointsDistribution: payload.pointsDistribution?.trim() || null,
    suggestedPlayers: payload.suggestedPlayers ?? 4,
    createdAt: new Date().toISOString(),
  }
  const list = readLocalTemplates()
  writeLocalTemplates([localCreated, ...list])
  return localCreated
}

export async function updateGameTemplate(
  id: string,
  payload: UpsertTemplatePayload,
): Promise<GameTemplate> {
  if (!templatesBackendUnsupported) {
    try {
      const updated = await apiRequest<GameTemplate>(
        `/api/host/templates/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          auth: true,
          trackHealth: false,
          body: payload,
        },
      )
      const list = readLocalTemplates().map((t) => (t.id === id ? updated : t))
      writeLocalTemplates(list)
      return updated
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        templatesBackendUnsupported = true
      } else {
        throw err
      }
    }
  }

  const list = readLocalTemplates()
  let updatedItem: GameTemplate | null = null
  const next = list.map((t) => {
    if (t.id !== id) return t
    updatedItem = {
      ...t,
      title: payload.title.trim(),
      category: payload.category,
      description: payload.description.trim(),
      rules: payload.rules?.trim() || null,
      gameUrl: payload.gameUrl?.trim() || null,
      pointsDistribution: payload.pointsDistribution?.trim() || null,
      suggestedPlayers: payload.suggestedPlayers ?? t.suggestedPlayers ?? 4,
      updatedAt: new Date().toISOString(),
    }
    return updatedItem
  })
  writeLocalTemplates(next)
  return updatedItem ?? { id, ...payload }
}

export async function deleteGameTemplate(id: string): Promise<void> {
  if (!templatesBackendUnsupported) {
    try {
      await apiRequest(`/api/host/templates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        auth: true,
        trackHealth: false,
      })
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        templatesBackendUnsupported = true
      } else {
        throw err
      }
    }
  }

  const next = readLocalTemplates().filter((t) => t.id !== id)
  writeLocalTemplates(next)
}

/* ==================== Spelers, Uitnodigingen & Naamwijzigingen ==================== */

export async function fetchHostPlayers(): Promise<HostPlayerRecord[]> {
  const res = await apiRequest<HostPlayerRecord[] | { players?: HostPlayerRecord[] } | null>(
    '/api/host/players',
    {
      method: 'GET',
      auth: true,
    },
  )
  if (!res) return []
  const list = Array.isArray(res) ? res : Array.isArray(res.players) ? res.players : []
  const nonHost = list.filter((p) => p.role !== 'HOST')
  const sortedByCreation = [...nonHost].sort((a, b) => {
    const tA = new Date(a.createdAt ?? 0).getTime() || 0
    const tB = new Date(b.createdAt ?? 0).getTime() || 0
    return tA - tB
  })
  const numberById = new Map<string, number>()
  sortedByCreation.forEach((p, idx) => {
    numberById.set(p.id, p.playerNumber && p.playerNumber > 0 ? p.playerNumber : idx + 1)
  })

  return list.map((p) => ({
    ...p,
    playerNumber: p.role === 'HOST' ? null : (numberById.get(p.id) ?? p.playerNumber ?? null),
    allowNameChange: Boolean(p.allowNameChange),
  }))
}

export async function inviteHostPlayer(payload: InvitePlayerPayload): Promise<InvitePlayerResponse> {
  const cleanEmail = payload.email.trim()
  const cleanName = payload.displayName?.trim() || cleanEmail.split('@')[0] || 'Nieuwe Speler'
  const cleanUsername =
    payload.username?.trim() ||
    cleanEmail
      .split('@')[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9_]/g, '') ||
    `speler${Date.now().toString().slice(-4)}`

  const body = {
    email: cleanEmail,
    displayName: cleanName,
    username: cleanUsername,
    secretMission: payload.secretMission?.trim() || null,
    points: payload.points ?? 0,
  }

  if (!unsupportedHostEndpoints.has('/api/host/players/invite')) {
    try {
      const res = await apiRequest<
        InvitePlayerResponse & { player?: HostPlayerRecord; activationUrl?: string }
      >('/api/host/players/invite', {
        method: 'POST',
        auth: true,
        body,
      })

      const token = res.activationToken ?? ''
      const fallbackUrl =
        token && typeof window !== 'undefined'
          ? `${window.location.origin}/activate/${encodeURIComponent(token)}`
          : null

      return {
        player: (res.player ?? (res as unknown as HostPlayerRecord)),
        activationLink: res.activationLink ?? res.activationUrl ?? fallbackUrl,
        activationToken: token || null,
        emailSent: res.emailSent ?? true,
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        unsupportedHostEndpoints.add('/api/host/players/invite')
      } else {
        throw err
      }
    }
  }

  // Fallback naar /api/host/players met gegenereerd tijdelijk wachtwoord
  const created = await apiRequest<
    HostPlayerRecord & { activationLink?: string; activationToken?: string }
  >('/api/host/players', {
    method: 'POST',
    auth: true,
    body: {
      ...body,
      password: `GD-${Math.random().toString(36).slice(2, 10)}!`,
    },
  })

  const link =
    created.activationLink ??
    (created.activationToken && typeof window !== 'undefined'
      ? `${window.location.origin}/activate/${encodeURIComponent(created.activationToken)}`
      : null)

  return {
    player: created,
    activationLink: link,
    activationToken: created.activationToken ?? null,
    emailSent: false,
  }
}

export async function togglePlayerNameChangeAllowed(
  userId: string,
  allowNameChange: boolean,
): Promise<unknown> {
  const encodedId = encodeURIComponent(userId)
  const candidates: Array<{ path: string; method: 'PATCH' | 'POST' }> = [
    { path: `/api/host/players/${encodedId}/allow-name-change`, method: 'PATCH' },
    { path: `/api/host/players/${encodedId}`, method: 'PATCH' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      return await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: { allowNameChange },
      })
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      throw err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Instelling bijwerken mislukt.')
}

export async function fetchNameChangeRequests(
  playersFallback?: HostPlayerRecord[],
): Promise<NameChangeRequest[]> {
  if (!nameRequestsBackendUnsupported) {
    try {
      const res = await apiRequest<
        NameChangeRequest[] | { requests?: NameChangeRequest[] } | null
      >('/api/host/name-requests', {
        method: 'GET',
        auth: true,
        trackHealth: false,
      })
      if (res) {
        const list = Array.isArray(res) ? res : (res.requests ?? [])
        return list.filter((r) => r.status === 'PENDING')
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        nameRequestsBackendUnsupported = true
      }
    }
  }

  if (!playersFallback) return []
  return playersFallback
    .filter((p) => Boolean(p.pendingDisplayName))
    .map((p) => ({
      id: p.id,
      userId: p.id,
      username: p.username,
      currentDisplayName: p.displayName,
      requestedDisplayName: p.pendingDisplayName ?? '',
      requestedAt: p.createdAt ?? new Date().toISOString(),
      status: 'PENDING' as const,
    }))
}

export async function resolveNameChangeRequest(
  request: NameChangeRequest,
  approve: boolean,
): Promise<unknown> {
  const reqId = encodeURIComponent(request.id)
  const userId = encodeURIComponent(request.userId)
  const action = approve ? 'approve' : 'reject'

  const candidates: Array<{ path: string; method: 'POST' | 'PATCH' }> = [
    { path: `/api/host/name-requests/${reqId}/${action}`, method: 'POST' },
    { path: `/api/host/players/${userId}/name-change`, method: 'PATCH' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      return await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        body: {
          approve,
          status: approve ? 'APPROVED' : 'REJECTED',
          displayName: approve ? request.requestedDisplayName : undefined,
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

  throw lastError instanceof Error ? lastError : new Error('Kon naamwijziging niet verwerken.')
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
