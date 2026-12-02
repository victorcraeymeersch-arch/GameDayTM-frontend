import { DEFAULT_GAME_TEMPLATES } from '@/config/gameModules'
import { ApiError, apiRequest } from '@/services/apiClient'
import { notifyDataUpdated } from '@/services/dataSync'
import { reportError } from '@/services/errorStore'
import { fetchPublicOverview, normalizeRound } from '@/services/publicApi'
import type {
  ActivityItem,
  AdjustPointsPayload,
  GameTemplate,
  HostPlayerRecord,
  InviteMailStatus,
  InvitePlayerPayload,
  InvitePlayerResponse,
  NameChangeRequest,
  ResetPasswordPayload,
  Round,
  UpdateMissionPayload,
  UpsertRoundPayload,
  UpsertTemplatePayload,
} from '@/types/gameday'
import { resolvePointsValue } from '@/utils/formatters'

const UNSUPPORTED_CACHE_KEY = 'gameday_unsupported_host_routes_v1'
const LOCAL_TEMPLATES_KEY = 'gameday_host_templates_v1'

function loadCachedUnsupported(): Set<string> {
  try {
    const raw = sessionStorage.getItem(UNSUPPORTED_CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as string[]
      if (Array.isArray(parsed)) return new Set(parsed)
    }
  } catch {
    // ignore
  }
  return new Set<string>()
}

const unsupportedHostEndpoints = loadCachedUnsupported()

function markUnsupported(key: string): void {
  unsupportedHostEndpoints.add(key)
  try {
    sessionStorage.setItem(UNSUPPORTED_CACHE_KEY, JSON.stringify([...unsupportedHostEndpoints]))
  } catch {
    // ignore
  }
}

let preferredPasswordRouteIndex: number | null = null
let preferredDeleteRouteIndex: number | null = null
let preferredUndoRouteIndex: number | null = null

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
  const res = await apiRequest('/api/host/points', {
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
  notifyDataUpdated('host:points')
  return res
}

/**
 * Kent ronde-punten direct toe via het ondersteunde `/api/host/points` endpoint
 * (met `roundId`) zonder eerst een niet-bestaand batch-endpoint te proberen dat 404 geeft.
 */
export async function awardRoundPointsBatch(
  roundId: string,
  entries: Array<{ userId: string; delta: number; reason?: string }>,
): Promise<void> {
  const nonZero = entries.filter((e) => e.delta !== 0)
  if (nonZero.length === 0) return

  for (const entry of nonZero) {
    await adjustPlayerPoints({
      userId: entry.userId,
      delta: entry.delta,
      reason: entry.reason?.trim() || 'Punten in game',
      roundId,
    })
  }
  notifyDataUpdated('host:round-points')
}

/**
 * Haalt recente activiteiten op via `/api/public/overview` (canoniek feed-endpoint)
 * zodat er geen 404 op `/api/host/activities` optreedt.
 */
export async function fetchHostActivities(): Promise<ActivityItem[]> {
  const overview = await fetchPublicOverview()
  return overview.activityFeed
}

export async function undoHostActivity(activityId?: string): Promise<unknown> {
  if (activityId) {
    const specificUrl = `/api/host/activities/${encodeURIComponent(activityId)}/undo`
    if (!unsupportedHostEndpoints.has(specificUrl)) {
      try {
        const res = await apiRequest(specificUrl, {
          method: 'POST',
          auth: true,
          logError: false,
        })
        notifyDataUpdated('host:undo')
        return res
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
          markUnsupported(specificUrl)
        } else {
          reportError(err, {
            category: 'API',
            context: 'Actie ongedaan maken',
            endpoint: specificUrl,
            showBanner: false,
          })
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
        logError: false,
        body: activityId ? { activityId } : {},
      })
      preferredUndoRouteIndex = idx
      notifyDataUpdated('host:undo')
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported(`${candidate.method}:${candidate.path}`)
        continue
      }
      reportError(err, {
        category: 'API',
        context: 'Actie ongedaan maken',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error
      ? lastError
      : new Error('Undo-actie wordt niet ondersteund door deze backend-versie.')
  reportError(finalErr, {
    category: 'API',
    context: 'Actie ongedaan maken',
    endpoint: '/api/host/undo',
    showBanner: false,
  })
  throw finalErr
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
  notifyDataUpdated('host:round-create')
  return normalizeRound(raw) as Round
}

export async function updateHostRound(
  roundId: string,
  payload: Partial<UpsertRoundPayload> & { endedAt?: string | null },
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
  notifyDataUpdated('host:round-update')
  return normalizeRound(raw) as Round
}

export async function finishHostRound(roundId: string): Promise<Round> {
  const res = await updateHostRound(roundId, {
    status: 'FINISHED',
    endedAt: new Date().toISOString(),
  })
  notifyDataUpdated('host:round-finish')
  return res
}

/* ==================== Templates Database (met session-cached backend check) ==================== */

export async function fetchGameTemplates(): Promise<GameTemplate[]> {
  if (!unsupportedHostEndpoints.has('/api/host/templates')) {
    try {
      const res = await apiRequest<GameTemplate[] | { templates?: GameTemplate[] } | null>(
        '/api/host/templates',
        {
          method: 'GET',
          auth: true,
          trackHealth: false,
          logError: false,
        },
      )
      if (res) {
        const list = Array.isArray(res) ? res : (res.templates ?? [])
        writeLocalTemplates(list)
        return list
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported('/api/host/templates')
      } else {
        reportError(err, {
          category: 'API',
          context: 'Game-templates ophalen (lokale fallback gebruikt)',
          endpoint: '/api/host/templates',
          showBanner: false,
        })
      }
    }
  }
  return readLocalTemplates()
}

export async function createGameTemplate(payload: UpsertTemplatePayload): Promise<GameTemplate> {
  if (!unsupportedHostEndpoints.has('/api/host/templates')) {
    try {
      const created = await apiRequest<GameTemplate>('/api/host/templates', {
        method: 'POST',
        auth: true,
        trackHealth: false,
        logError: false,
        body: payload,
      })
      const current = readLocalTemplates()
      writeLocalTemplates([created, ...current])
      return created
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported('/api/host/templates')
      } else {
        reportError(err, {
          category: 'API',
          context: 'Game-template opslaan',
          endpoint: '/api/host/templates',
          showBanner: false,
        })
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
  if (!unsupportedHostEndpoints.has('/api/host/templates')) {
    try {
      const updated = await apiRequest<GameTemplate>(
        `/api/host/templates/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          auth: true,
          trackHealth: false,
          logError: false,
          body: payload,
        },
      )
      const list = readLocalTemplates().map((t) => (t.id === id ? updated : t))
      writeLocalTemplates(list)
      return updated
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported('/api/host/templates')
      } else {
        reportError(err, {
          category: 'API',
          context: 'Game-template bijwerken',
          endpoint: `/api/host/templates/${id}`,
          showBanner: false,
        })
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
  if (!unsupportedHostEndpoints.has('/api/host/templates')) {
    try {
      await apiRequest(`/api/host/templates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        auth: true,
        trackHealth: false,
        logError: false,
      })
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported('/api/host/templates')
      } else {
        reportError(err, {
          category: 'API',
          context: 'Game-template verwijderen',
          endpoint: `/api/host/templates/${id}`,
          showBanner: false,
        })
        throw err
      }
    }
  }

  const next = readLocalTemplates().filter((t) => t.id !== id)
  writeLocalTemplates(next)
}

/* ==================== Spelers, Uitnodigingen & Naamwijzigingen ==================== */

interface RawMailFields {
  emailSent?: boolean | null
  inviteEmailSent?: boolean | null
  emailStatus?: string | null
  inviteEmailStatus?: string | null
  mailStatus?: string | null
  emailError?: string | null
  inviteEmailError?: string | null
  mailError?: string | null
  emailSentAt?: string | null
  inviteEmailSentAt?: string | null
  lastInviteEmailAt?: string | null
  message?: string | null
}

function buildFallbackActivationLink(token: string | null | undefined): string | null {
  const clean = token?.trim()
  if (!clean || typeof window === 'undefined') return null
  return `${window.location.origin}/activate/${encodeURIComponent(clean)}`
}

function resolveInviteMailDetails(
  raw: RawMailFields | null | undefined,
  defaultStatus?: InviteMailStatus,
): {
  emailStatus: InviteMailStatus | undefined
  emailSent: boolean
  emailError: string | null
  emailSentAt: string | null
} {
  const rawError =
    raw?.emailError ?? raw?.inviteEmailError ?? raw?.mailError ?? null
  const cleanError = typeof rawError === 'string' && rawError.trim() ? rawError.trim() : null
  const rawSentAt =
    raw?.emailSentAt ?? raw?.inviteEmailSentAt ?? raw?.lastInviteEmailAt ?? null
  const rawSentFlag =
    typeof raw?.emailSent === 'boolean'
      ? raw.emailSent
      : typeof raw?.inviteEmailSent === 'boolean'
        ? raw.inviteEmailSent
        : undefined
  const rawStatus = (raw?.emailStatus ?? raw?.inviteEmailStatus ?? raw?.mailStatus ?? '')
    .toString()
    .trim()
    .toUpperCase()

  let status: InviteMailStatus | undefined = defaultStatus
  if (rawStatus === 'SENT' || rawStatus === 'DELIVERED' || rawStatus === 'OK' || rawStatus === 'SUCCESS') {
    status = 'SENT'
  } else if (
    rawStatus === 'NOT_CONFIGURED' ||
    rawStatus === 'UNCONFIGURED' ||
    rawStatus === 'SKIPPED' ||
    rawStatus === 'DISABLED'
  ) {
    status = 'NOT_CONFIGURED'
  } else if (rawStatus === 'FAILED' || rawStatus === 'ERROR' || rawStatus === 'BOUNCED') {
    status = 'FAILED'
  } else if (rawSentFlag === true) {
    status = 'SENT'
  } else if (rawSentFlag === false) {
    if (
      cleanError &&
      /not configured|unconfigured|smtp|niet geconfigureerd|geen mail/i.test(cleanError)
    ) {
      status = 'NOT_CONFIGURED'
    } else if (cleanError) {
      status = 'FAILED'
    } else {
      status = 'NOT_CONFIGURED'
    }
  } else if (cleanError) {
    status = /not configured|unconfigured|smtp|niet geconfigureerd|geen mail/i.test(cleanError)
      ? 'NOT_CONFIGURED'
      : 'FAILED'
  }

  return {
    emailStatus: status,
    emailSent: status === 'SENT',
    emailError: cleanError,
    emailSentAt: rawSentAt,
  }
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

  return list.map((p) => {
    const rawAny = p as HostPlayerRecord &
      RawMailFields & {
        requestedDisplayName?: string | null
        activationUrl?: string | null
        activationToken?: string | null
      }
    const mail = resolveInviteMailDetails(rawAny)
    const fallbackLink = buildFallbackActivationLink(rawAny.activationToken)
    return {
      ...p,
      points: resolvePointsValue(p, 0),
      playerNumber: p.role === 'HOST' ? null : (numberById.get(p.id) ?? p.playerNumber ?? null),
      allowNameChange: Boolean(p.allowNameChange),
      pendingDisplayName: p.pendingDisplayName ?? rawAny.requestedDisplayName ?? null,
      activationLink: p.activationLink ?? rawAny.activationUrl ?? fallbackLink,
      emailSent: mail.emailStatus ? mail.emailSent : p.emailSent,
      emailStatus: mail.emailStatus ?? p.emailStatus ?? null,
      emailError: mail.emailError ?? p.emailError ?? null,
      emailSentAt: mail.emailSentAt ?? p.emailSentAt ?? null,
    }
  })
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

  const startPoints = Number(payload.points ?? 0) || 0

  const body = {
    email: cleanEmail,
    displayName: cleanName,
    username: cleanUsername,
    secretMission: payload.secretMission?.trim() || null,
    points: startPoints,
    initialPoints: startPoints,
    startingPoints: startPoints,
    score: startPoints,
  }

  let resultPlayer: HostPlayerRecord | null = null
  let activationLink: string | null = null
  let activationToken: string | null = null
  let emailSent = false
  let emailStatus: InviteMailStatus = 'NOT_CONFIGURED'
  let emailError: string | null = null
  let responseMessage: string | null = null

  if (!unsupportedHostEndpoints.has('/api/host/players/invite')) {
    try {
      const res = await apiRequest<
        InvitePlayerResponse &
          RawMailFields & { player?: HostPlayerRecord & RawMailFields; activationUrl?: string }
      >('/api/host/players/invite', {
        method: 'POST',
        auth: true,
        logError: false,
        body,
      })

      activationToken = res.activationToken ?? null
      const fallbackUrl = buildFallbackActivationLink(activationToken)

      resultPlayer = res.player ?? (res as unknown as HostPlayerRecord)
      activationLink = res.activationLink ?? res.activationUrl ?? fallbackUrl

      const mail = resolveInviteMailDetails(
        {
          emailSent: res.emailSent ?? res.player?.emailSent,
          inviteEmailSent: res.inviteEmailSent ?? res.player?.inviteEmailSent,
          emailStatus: res.emailStatus ?? res.player?.emailStatus,
          inviteEmailStatus: res.inviteEmailStatus ?? res.player?.inviteEmailStatus,
          mailStatus: res.mailStatus ?? res.player?.mailStatus,
          emailError: res.emailError ?? res.player?.emailError,
          inviteEmailError: res.inviteEmailError ?? res.player?.inviteEmailError,
          mailError: res.mailError ?? res.player?.mailError,
        },
        'SENT',
      )
      emailStatus = mail.emailStatus ?? 'SENT'
      emailSent = mail.emailSent
      emailError = mail.emailError
      responseMessage = typeof res.message === 'string' ? res.message : null
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported('/api/host/players/invite')
      } else {
        reportError(err, {
          category: 'API',
          context: 'Speler uitnodigen',
          endpoint: '/api/host/players/invite',
          showBanner: false,
        })
        throw err
      }
    }
  }

  if (!resultPlayer) {
    const created = await apiRequest<
      HostPlayerRecord & RawMailFields & { activationLink?: string; activationToken?: string }
    >('/api/host/players', {
      method: 'POST',
      auth: true,
      body: {
        ...body,
        password: `GD-${Math.random().toString(36).slice(2, 10)}!`,
      },
    })

    resultPlayer = created
    activationToken = created.activationToken ?? null
    activationLink = created.activationLink ?? buildFallbackActivationLink(activationToken)
    const mail = resolveInviteMailDetails(created, 'NOT_CONFIGURED')
    emailStatus = mail.emailStatus ?? 'NOT_CONFIGURED'
    emailSent = mail.emailSent
    emailError = mail.emailError
    responseMessage = typeof created.message === 'string' ? created.message : null
  }

  // Zorg dat startpunten gegarandeerd worden bijgeboekt als de backend-create het veld negeert
  const returnedPoints = resolvePointsValue(resultPlayer, 0)
  resultPlayer = {
    ...resultPlayer,
    points: returnedPoints,
    activationLink: resultPlayer.activationLink ?? activationLink,
    emailSent,
    emailStatus,
    emailError,
  }

  if (startPoints !== 0 && returnedPoints === 0 && resultPlayer.id) {
    try {
      await adjustPlayerPoints({
        userId: resultPlayer.id,
        delta: startPoints,
        reason: 'Startpunten bij aanmaken speler',
      })
      resultPlayer = { ...resultPlayer, points: startPoints }
    } catch (err) {
      reportError(err, {
        category: 'API',
        context: 'Startpunten bijboeken bij speler aanmaken',
        endpoint: '/api/host/points',
        showBanner: true,
      })
    }
  }

  notifyDataUpdated('host:player-invite')

  return {
    player: resultPlayer,
    activationLink,
    activationToken,
    emailSent,
    emailStatus,
    emailError,
    message: responseMessage,
  }
}

export async function resendPlayerInviteEmail(userId: string): Promise<InvitePlayerResponse> {
  const endpoint = `/api/host/players/${encodeURIComponent(userId)}/resend-invite`
  const res = await apiRequest<
    InvitePlayerResponse &
      RawMailFields & {
        player?: HostPlayerRecord & RawMailFields
        activationUrl?: string
      }
  >(endpoint, {
    method: 'POST',
    auth: true,
  })

  const activationToken = res.activationToken ?? null
  const activationLink =
    res.activationLink ?? res.activationUrl ?? buildFallbackActivationLink(activationToken)

  const mail = resolveInviteMailDetails(
    {
      emailSent: res.emailSent ?? res.player?.emailSent,
      inviteEmailSent: res.inviteEmailSent ?? res.player?.inviteEmailSent,
      emailStatus: res.emailStatus ?? res.player?.emailStatus,
      inviteEmailStatus: res.inviteEmailStatus ?? res.player?.inviteEmailStatus,
      mailStatus: res.mailStatus ?? res.player?.mailStatus,
      emailError: res.emailError ?? res.player?.emailError,
      inviteEmailError: res.inviteEmailError ?? res.player?.inviteEmailError,
      mailError: res.mailError ?? res.player?.mailError,
      emailSentAt: res.emailSentAt ?? res.player?.emailSentAt,
    },
    'SENT',
  )

  const playerBase = res.player ?? (res as unknown as HostPlayerRecord)
  const player: HostPlayerRecord = {
    ...playerBase,
    id: playerBase?.id || userId,
    points: resolvePointsValue(playerBase, 0),
    activationLink: playerBase?.activationLink ?? activationLink,
    emailSent: mail.emailSent,
    emailStatus: mail.emailStatus ?? 'SENT',
    emailError: mail.emailError,
    emailSentAt: mail.emailSentAt,
  }

  notifyDataUpdated('host:player-resend-invite')

  return {
    player,
    activationLink: player.activationLink ?? activationLink,
    activationToken,
    emailSent: mail.emailSent,
    emailStatus: mail.emailStatus ?? 'SENT',
    emailError: mail.emailError,
    message: typeof res.message === 'string' ? res.message : null,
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
    if (unsupportedHostEndpoints.has(`toggleName:${candidate.path}`)) continue
    try {
      const res = await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        logError: false,
        body: { allowNameChange },
      })
      notifyDataUpdated('host:allow-name')
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported(`toggleName:${candidate.path}`)
        continue
      }
      reportError(err, {
        category: 'API',
        context: 'Naamwijziging-schakelaar bijwerken',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Instelling bijwerken mislukt.')
  reportError(finalErr, {
    category: 'API',
    context: 'Naamwijziging-schakelaar bijwerken',
    endpoint: `/api/host/players/${encodedId}`,
    showBanner: false,
  })
  throw finalErr
}

/**
 * Leidt openstaande naamwijzigingsverzoeken af uit `/api/host/players` zonder
 * een niet-bestaand `/api/host/name-requests` endpoint te pollen (geen 404-spam).
 */
export function extractNameChangeRequestsFromPlayers(
  players: HostPlayerRecord[],
): NameChangeRequest[] {
  return players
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
  const userId = encodeURIComponent(request.userId)

  const candidates: Array<{ path: string; method: 'POST' | 'PATCH' }> = [
    { path: `/api/host/players/${userId}/name-change`, method: 'PATCH' },
    { path: `/api/host/players/${userId}`, method: 'PATCH' },
  ]

  let lastError: unknown
  for (const candidate of candidates) {
    if (unsupportedHostEndpoints.has(`resolveName:${candidate.path}`)) continue
    try {
      const res = await apiRequest(candidate.path, {
        method: candidate.method,
        auth: true,
        logError: false,
        body: {
          approve,
          status: approve ? 'APPROVED' : 'REJECTED',
          displayName: approve ? request.requestedDisplayName : undefined,
          pendingDisplayName: null,
        },
      })
      notifyDataUpdated('host:name-resolve')
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markUnsupported(`resolveName:${candidate.path}`)
        continue
      }
      reportError(err, {
        category: 'API',
        context: 'Naamwijzigingsverzoek verwerken',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Kon naamwijziging niet verwerken.')
  reportError(finalErr, {
    category: 'API',
    context: 'Naamwijzigingsverzoek verwerken',
    endpoint: `/api/host/players/${userId}`,
    showBanner: false,
  })
  throw finalErr
}

export async function updatePlayerSecretMission(
  payload: UpdateMissionPayload & { previousPoints?: number },
): Promise<HostPlayerRecord> {
  const bonus = Number(payload.bonusPoints ?? 0) || 0
  const updated = await apiRequest<HostPlayerRecord>(
    `/api/host/players/${encodeURIComponent(payload.userId)}/secret-mission`,
    {
      method: 'PATCH',
      auth: true,
      body: {
        secretMission: payload.secretMission?.trim(),
        secretMissionStatus: payload.secretMissionStatus,
        bonusPoints: payload.secretMissionStatus === 'COMPLETED' ? bonus : 0,
      },
    },
  )

  // Controleer of de backend de bonuspunten direct verrekend heeft; zo niet, boek ze expliciet
  if (payload.secretMissionStatus === 'COMPLETED' && bonus !== 0) {
    const prev = payload.previousPoints
    const next = resolvePointsValue(updated, Number.NaN)
    const alreadyApplied =
      typeof prev === 'number' && !Number.isNaN(next) && next >= prev + bonus

    if (!alreadyApplied) {
      await adjustPlayerPoints({
        userId: payload.userId,
        delta: bonus,
        reason: 'Geheime opdracht voltooid!',
      })
    }
  }

  notifyDataUpdated('host:secret-mission')
  return {
    ...updated,
    points: resolvePointsValue(updated, payload.previousPoints ?? 0),
  }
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
        logError: false,
        body,
      })
      preferredPasswordRouteIndex = idx
      return res
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      reportError(err, {
        category: 'API',
        context: 'Wachtwoord resetten',
        endpoint: candidate.path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Wachtwoord resetten niet beschikbaar.')
  reportError(finalErr, {
    category: 'API',
    context: 'Wachtwoord resetten',
    endpoint: `/api/host/players/${encodedId}/reset-password`,
    showBanner: false,
  })
  throw finalErr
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
        logError: false,
      })
      preferredDeleteRouteIndex = idx
      notifyDataUpdated('host:player-delete')
      return
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      reportError(err, {
        category: 'API',
        context: 'Speler verwijderen',
        endpoint: path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error ? lastError : new Error('Speler verwijderen mislukt.')
  reportError(finalErr, {
    category: 'API',
    context: 'Speler verwijderen',
    endpoint: `/api/host/players/${encodedId}`,
    showBanner: false,
  })
  throw finalErr
}
