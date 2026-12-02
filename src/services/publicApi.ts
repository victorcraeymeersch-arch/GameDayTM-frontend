import { DEFAULT_HOST_SOCIALS, TWITCH_CHANNEL_URL, YOUTUBE_CHANNEL_URL } from '@/config/gameModules'
import { ApiError, apiRequest } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import type {
  ActivityItem,
  LeaderboardPlayer,
  PastStreamItem,
  PlayerRoundRecord,
  PointsHistoryPoint,
  PublicOverviewResponse,
  Round,
  RoundParticipant,
  RoundPlayerScore,
  StreamChannelStatus,
  StreamStatusResponse,
} from '@/types/gameday'
import { computeRoundDurationSeconds, resolvePointsValue } from '@/utils/formatters'

type RawOverview = Partial<PublicOverviewResponse> & {
  players?: LeaderboardPlayer[]
  activities?: ActivityItem[]
  feed?: ActivityItem[]
  events?: ActivityItem[]
  streamViewerCount?: number | null
}

const PUBLIC_UNSUPPORTED_KEY = 'gameday_unsupported_public_routes_v1'

function loadPublicUnsupported(): Set<string> {
  try {
    const raw = sessionStorage.getItem(PUBLIC_UNSUPPORTED_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as string[]
      if (Array.isArray(parsed)) return new Set(parsed)
    }
  } catch {
    // ignore
  }
  return new Set<string>()
}

const unsupportedPublicEndpoints = loadPublicUnsupported()

function markPublicUnsupported(url: string): void {
  unsupportedPublicEndpoints.add(url)
  try {
    sessionStorage.setItem(PUBLIC_UNSUPPORTED_KEY, JSON.stringify([...unsupportedPublicEndpoints]))
  } catch {
    // ignore
  }
}

let heartbeatEndpointUnavailable = unsupportedPublicEndpoints.has('/api/public/stream/heartbeat')

function getViewerSessionId(): string {
  const key = 'gameday_viewer_sid'
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    sessionStorage.setItem(key, generated)
    return generated
  } catch {
    return `v-${Date.now()}`
  }
}

export function normalizeRound(rawRound: Round | null | undefined): Round | null {
  if (!rawRound) return null
  const multiplier = rawRound.pointsMultiplier ?? rawRound.multiplier ?? null
  const gameUrl = rawRound.gameUrl ?? rawRound.externalUrl ?? null
  const participants: RoundParticipant[] = Array.isArray(rawRound.participants)
    ? rawRound.participants.map((p) => ({
        ...p,
        pointsAwarded:
          p.pointsAwarded !== undefined && p.pointsAwarded !== null
            ? resolvePointsValue(p.pointsAwarded, 0)
            : null,
      }))
    : []
  const participantIds: string[] = Array.isArray(rawRound.participantIds)
    ? rawRound.participantIds
    : participants.map((p) => p.id)

  const playerScores: RoundPlayerScore[] = Array.isArray(rawRound.playerScores)
    ? rawRound.playerScores.map((s) => ({
        ...s,
        points: resolvePointsValue(s, 0),
      }))
    : []

  const computedDuration = computeRoundDurationSeconds(
    rawRound.startedAt,
    rawRound.endedAt,
    rawRound.durationSeconds,
  )

  return {
    ...rawRound,
    gameUrl,
    externalUrl: gameUrl,
    lobbyUrl: rawRound.lobbyUrl ?? null,
    roomCode: rawRound.roomCode ?? null,
    rules: rawRound.rules ?? rawRound.instructions ?? null,
    instructions: rawRound.instructions ?? rawRound.rules ?? null,
    pointsDistribution: rawRound.pointsDistribution ?? null,
    participantIds,
    participants,
    playerScores,
    pointsMultiplier: multiplier,
    multiplier,
    durationSeconds: computedDuration,
    remainingSeconds:
      rawRound.remainingSeconds !== undefined && rawRound.remainingSeconds !== null
        ? Number(rawRound.remainingSeconds)
        : null,
  }
}

function assignPlayerNumbers(players: LeaderboardPlayer[]): Map<string, number> {
  const byCreation = [...players].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : NaN
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : NaN
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
      return timeA - timeB
    }
    const idA = Number(a.id)
    const idB = Number(b.id)
    if (!Number.isNaN(idA) && !Number.isNaN(idB) && idA !== idB) {
      return idA - idB
    }
    return String(a.id).localeCompare(String(b.id))
  })

  const map = new Map<string, number>()
  byCreation.forEach((p, idx) => {
    map.set(p.id, p.playerNumber && p.playerNumber > 0 ? p.playerNumber : idx + 1)
  })
  return map
}

export function normalizeScoreHistory(rawHistory: unknown): PointsHistoryPoint[] {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return []

  const items = rawHistory
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => {
      const rawLabel =
        (typeof entry.label === 'string' && entry.label.trim()) ||
        (typeof entry.roundTitle === 'string' && entry.roundTitle.trim()) ||
        (typeof entry.title === 'string' && entry.title.trim()) ||
        (typeof entry.reason === 'string' && entry.reason.trim()) ||
        (typeof entry.gameTitle === 'string' && entry.gameTitle.trim()) ||
        `Stap ${idx + 1}`

      const rawRoundTitle =
        (typeof entry.roundTitle === 'string' && entry.roundTitle.trim()) ||
        (typeof entry.title === 'string' && entry.title.trim()) ||
        (typeof entry.reason === 'string' && entry.reason.trim()) ||
        rawLabel

      const hasExplicitDelta =
        entry.pointsDelta !== undefined ||
        entry.delta !== undefined ||
        entry.deltaPoints !== undefined ||
        entry.pointsAwarded !== undefined
      const rawDelta = hasExplicitDelta
        ? Number(
            entry.pointsDelta ??
              entry.delta ??
              entry.deltaPoints ??
              entry.pointsAwarded ??
              0,
          )
        : undefined

      const hasExplicitCumulative =
        entry.cumulativeScore !== undefined ||
        entry.cumulativePoints !== undefined ||
        entry.points !== undefined ||
        entry.score !== undefined ||
        entry.totalPoints !== undefined
      const rawCumulative = hasExplicitCumulative
        ? Number(
            entry.cumulativeScore ??
              entry.cumulativePoints ??
              entry.points ??
              entry.score ??
              entry.totalPoints ??
              0,
          )
        : undefined

      const ts =
        (typeof entry.timestamp === 'string' && entry.timestamp) ||
        (typeof entry.createdAt === 'string' && entry.createdAt) ||
        (typeof entry.playedAt === 'string' && entry.playedAt) ||
        undefined

      return {
        label: rawLabel.length > 18 ? `${rawLabel.slice(0, 16)}…` : rawLabel,
        roundTitle: rawRoundTitle,
        roundId: typeof entry.roundId === 'string' ? entry.roundId : null,
        category: typeof entry.category === 'string' ? entry.category : null,
        type: typeof entry.type === 'string' ? entry.type : null,
        timestamp: ts,
        rawCumulative:
          rawCumulative !== undefined && Number.isFinite(rawCumulative) ? rawCumulative : undefined,
        rawDelta: rawDelta !== undefined && Number.isFinite(rawDelta) ? rawDelta : undefined,
      }
    })

  let running = 0
  return items.map((item, idx) => {
    const delta =
      item.rawDelta !== undefined
        ? item.rawDelta
        : item.rawCumulative !== undefined
          ? idx === 0
            ? item.rawCumulative
            : item.rawCumulative - running
          : 0

    const cumulative = item.rawCumulative !== undefined ? item.rawCumulative : running + delta
    running = cumulative

    return {
      label: item.label,
      points: cumulative,
      cumulativeScore: cumulative,
      delta,
      pointsDelta: delta,
      roundTitle: item.roundTitle,
      roundId: item.roundId,
      category: item.category,
      type: item.type,
      timestamp: item.timestamp,
    }
  })
}

export function normalizeRoundHistory(rawRounds: unknown): PlayerRoundRecord[] {
  if (!Array.isArray(rawRounds) || rawRounds.length === 0) return []

  return rawRounds
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => {
      const roundTitle =
        (typeof entry.roundTitle === 'string' && entry.roundTitle.trim()) ||
        (typeof entry.title === 'string' && entry.title.trim()) ||
        (typeof entry.label === 'string' && entry.label.trim()) ||
        `Onderdeel ${idx + 1}`

      const pts = Number(
        entry.pointsDelta ??
          entry.points ??
          entry.delta ??
          entry.pointsAwarded ??
          entry.score ??
          0,
      )
      const safePts = Number.isFinite(pts) ? pts : 0

      const rawCum =
        entry.cumulativeScore ?? entry.cumulativePoints ?? undefined
      const cumNum =
        rawCum !== undefined && Number.isFinite(Number(rawCum)) ? Number(rawCum) : undefined

      return {
        roundId:
          (typeof entry.roundId === 'string' && entry.roundId) ||
          (typeof entry.id === 'string' && entry.id) ||
          `rec-${idx}`,
        roundTitle,
        category: typeof entry.category === 'string' ? entry.category : undefined,
        points: safePts,
        pointsDelta: safePts,
        cumulativePoints: cumNum,
        cumulativeScore: cumNum,
        durationSeconds:
          entry.durationSeconds !== undefined && entry.durationSeconds !== null
            ? Number(entry.durationSeconds)
            : null,
        playedAt:
          (typeof entry.playedAt === 'string' && entry.playedAt) ||
          (typeof entry.timestamp === 'string' && entry.timestamp) ||
          (typeof entry.createdAt === 'string' && entry.createdAt) ||
          null,
        rank:
          entry.rank !== undefined && entry.rank !== null ? Number(entry.rank) : null,
        isMvp: Boolean(entry.isMvp),
        note:
          (typeof entry.note === 'string' && entry.note) ||
          (typeof entry.reason === 'string' && entry.reason) ||
          null,
      }
    })
}

export function normalizeLeaderboard(players: unknown): LeaderboardPlayer[] {
  if (!Array.isArray(players)) return []
  const typed = (players as LeaderboardPlayer[]).filter((p) => p && p.role !== 'HOST')
  const numberMap = assignPlayerNumbers(typed)

  const withPoints = typed.map((player) => ({
    player,
    points: resolvePointsValue(player, 0),
    playerNumber: numberMap.get(player.id) ?? player.playerNumber ?? 9999,
  }))

  withPoints.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (a.playerNumber !== b.playerNumber) return a.playerNumber - b.playerNumber
    return (a.player.displayName ?? '').localeCompare(b.player.displayName ?? '')
  })

  return withPoints.map(({ player, points, playerNumber }, index) => {
    const rawAny = player as LeaderboardPlayer & { scoreHistory?: unknown }
    const normalizedScore = normalizeScoreHistory(rawAny.scoreHistory ?? rawAny.pointsHistory)
    const normalizedRounds = normalizeRoundHistory(rawAny.roundHistory)

    return {
      ...player,
      playerNumber,
      rank: index + 1,
      points,
      age: player?.age !== undefined && player?.age !== null ? Number(player.age) : null,
      bio: player?.bio ?? null,
      socials: player?.socials ?? null,
      gamePreferences: Array.isArray(player?.gamePreferences) ? player.gamePreferences : [],
      previousRank: player?.previousRank ?? null,
      trendDelta: player?.trendDelta ?? null,
      activePowerups: Array.isArray(player?.activePowerups) ? player.activePowerups : [],
      roundHistory: normalizedRounds.length > 0 ? normalizedRounds : undefined,
      pointsHistory: normalizedScore.length > 0 ? normalizedScore : undefined,
      scoreHistory: normalizedScore.length > 0 ? normalizedScore : undefined,
    }
  })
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

export function deriveRoundRecordsFromHistory(
  pointsHistory: PointsHistoryPoint[],
): PlayerRoundRecord[] {
  if (pointsHistory.length === 0) return []
  return pointsHistory
    .map((pt, idx) => {
      const delta = pt.pointsDelta ?? pt.delta ?? pt.points
      return {
        roundId: pt.roundId ?? `hist-${idx}`,
        roundTitle: pt.roundTitle || pt.label || `Onderdeel ${idx + 1}`,
        category: pt.category ?? pt.type ?? undefined,
        points: delta,
        pointsDelta: delta,
        cumulativePoints: pt.cumulativeScore ?? pt.points,
        cumulativeScore: pt.cumulativeScore ?? pt.points,
        durationSeconds: null,
        playedAt: pt.timestamp ?? null,
        rank: null,
        isMvp: false,
        note: null,
      }
    })
    .reverse()
}

export function buildPlayerRecordDetails(
  player: LeaderboardPlayer,
  rounds: Round[],
  activityFeed: ActivityItem[],
): {
  roundHistory: PlayerRoundRecord[]
  pointsHistory: PointsHistoryPoint[]
} {
  const existingHistory = normalizeScoreHistory(player.scoreHistory ?? player.pointsHistory)
  const existingRounds = normalizeRoundHistory(player.roundHistory)

  if (existingHistory.length > 0 && existingRounds.length > 0) {
    return {
      roundHistory: existingRounds,
      pointsHistory: existingHistory,
    }
  }

  const roundRecords: PlayerRoundRecord[] = []
  const orderedRounds = [...rounds].sort((a, b) => {
    const tA = new Date(a.startedAt ?? a.createdAt ?? 0).getTime() || 0
    const tB = new Date(b.startedAt ?? b.createdAt ?? 0).getTime() || 0
    return tA - tB
  })

  const coveredRoundIds = new Set<string>()
  const coveredRoundTitles = new Set<string>()

  for (const r of orderedRounds) {
    const scoreEntry = r.playerScores?.find((s) => s.userId === player.id)
    const participantEntry = r.participants?.find((p) => p.id === player.id)
    const matchingActivities = activityFeed.filter(
      (a) =>
        !a.undone &&
        a.playerId === player.id &&
        (a.roundId === r.id || (a.roundTitle && a.roundTitle === r.title)) &&
        typeof a.deltaPoints === 'number',
    )

    const activitySum = matchingActivities.reduce((sum, a) => sum + Number(a.deltaPoints ?? 0), 0)
    const participated =
      Boolean(scoreEntry) ||
      Boolean(participantEntry) ||
      Boolean(r.participantIds?.includes(player.id)) ||
      matchingActivities.length > 0

    if (!participated) continue

    coveredRoundIds.add(r.id)
    if (r.title) coveredRoundTitles.add(r.title)

    const pts = Number(
      scoreEntry?.points ??
        participantEntry?.pointsAwarded ??
        (matchingActivities.length > 0 ? activitySum : 0),
    )

    roundRecords.push({
      roundId: r.id,
      roundTitle: r.title,
      category: r.category,
      points: pts,
      pointsDelta: pts,
      durationSeconds: r.durationSeconds ?? null,
      playedAt: r.endedAt ?? r.startedAt ?? r.createdAt ?? null,
      rank: scoreEntry?.rank ?? null,
      isMvp: r.mvpUserId === player.id,
      note: scoreEntry?.note ?? participantEntry?.note ?? null,
    })
  }

  // Voeg losse punten-events (startpunten, geheime opdrachten, bonussen) toe die niet in een ronde-record zitten
  const extraActivities = [...activityFeed]
    .filter(
      (a) =>
        !a.undone &&
        a.playerId === player.id &&
        typeof a.deltaPoints === 'number' &&
        a.deltaPoints !== 0 &&
        !(a.roundId && coveredRoundIds.has(a.roundId)) &&
        !(a.roundTitle && coveredRoundTitles.has(a.roundTitle)),
    )
    .sort((a, b) => (new Date(a.createdAt).getTime() || 0) - (new Date(b.createdAt).getTime() || 0))

  interface TimelineSource {
    sortMs: number
    order: number
    label: string
    roundTitle: string
    roundId?: string | null
    category?: string | null
    delta: number
    timestamp?: string
    roundRecord?: PlayerRoundRecord
  }

  const timelineSources: TimelineSource[] = []
  let seq = 0

  for (const rec of roundRecords) {
    timelineSources.push({
      sortMs: rec.playedAt ? new Date(rec.playedAt).getTime() || 0 : 0,
      order: seq++,
      label: rec.roundTitle.length > 16 ? `${rec.roundTitle.slice(0, 14)}…` : rec.roundTitle,
      roundTitle: rec.roundTitle,
      roundId: rec.roundId,
      category: rec.category ?? null,
      delta: rec.points,
      timestamp: rec.playedAt ?? undefined,
      roundRecord: rec,
    })
  }

  for (const ev of extraActivities) {
    const title = ev.roundTitle || ev.title || ev.message || 'Punten-aanpassing'
    timelineSources.push({
      sortMs: ev.createdAt ? new Date(ev.createdAt).getTime() || 0 : 0,
      order: seq++,
      label: title.length > 16 ? `${title.slice(0, 14)}…` : title,
      roundTitle: title,
      roundId: ev.roundId ?? null,
      category: ev.type ?? 'BONUS',
      delta: Number(ev.deltaPoints ?? 0),
      timestamp: ev.createdAt,
    })
  }

  timelineSources.sort((a, b) => {
    if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs
    return a.order - b.order
  })

  const builtHistory: PointsHistoryPoint[] = []
  let running = 0
  for (const src of timelineSources) {
    running += src.delta
    if (src.roundRecord) {
      src.roundRecord.cumulativePoints = running
      src.roundRecord.cumulativeScore = running
    }
    builtHistory.push({
      label: src.label,
      points: running,
      cumulativeScore: running,
      delta: src.delta,
      pointsDelta: src.delta,
      roundTitle: src.roundTitle,
      roundId: src.roundId,
      category: src.category,
      timestamp: src.timestamp,
    })
  }

  // Zorg dat het laatste grafiekpunt altijd aansluit bij de werkelijke totaalscore als er punten zijn
  if (builtHistory.length === 0) {
    if (player.points !== 0) {
      builtHistory.push({
        label: 'Start / Stand',
        points: player.points,
        cumulativeScore: player.points,
        delta: player.points,
        pointsDelta: player.points,
        roundTitle: 'Huidige totaalscore',
      })
    }
  } else {
    const last = builtHistory[builtHistory.length - 1]
    if (last && last.points !== player.points) {
      const diff = player.points - last.points
      builtHistory.push({
        label: 'Totaalstand',
        points: player.points,
        cumulativeScore: player.points,
        delta: diff,
        pointsDelta: diff,
        roundTitle: 'Startpunten / overige bonus',
      })
    }
  }

  const finalPointsHistory = existingHistory.length > 0 ? existingHistory : builtHistory
  const finalRoundHistory =
    existingRounds.length > 0
      ? existingRounds
      : roundRecords.length > 0
        ? [...roundRecords].reverse()
        : deriveRoundRecordsFromHistory(finalPointsHistory)

  return {
    roundHistory: finalRoundHistory,
    pointsHistory: finalPointsHistory,
  }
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
  const rounds = Array.isArray(safeRaw.rounds)
    ? (safeRaw.rounds as Round[]).map((r) => normalizeRound(r) as Round)
    : []
  const activeRound = normalizeRound(
    safeRaw.activeRound ?? rounds.find((round) => round.status === 'ACTIVE') ?? null,
  )

  return {
    activeRound,
    rounds,
    leaderboard: normalizeLeaderboard(rawPlayers),
    activityFeed: normalizeActivity(rawFeed),
    viewerCount: safeRaw.viewerCount ?? safeRaw.streamViewerCount ?? null,
    serverTime: safeRaw.serverTime,
  }
}

export async function fetchPublicPlayerProfile(
  playerId: string,
  overviewFallback?: PublicOverviewResponse,
): Promise<{
  player: LeaderboardPlayer | null
  roundHistory: PlayerRoundRecord[]
  pointsHistory: PointsHistoryPoint[]
}> {
  const url = `/api/public/players/${encodeURIComponent(playerId)}`
  if (!unsupportedPublicEndpoints.has(url)) {
    try {
      const raw = await apiRequest<{
        player?: LeaderboardPlayer & { scoreHistory?: unknown }
        roundHistory?: unknown
        rounds?: unknown
        pointsHistory?: unknown
        scoreHistory?: unknown
      } | null>(url, {
        method: 'GET',
        auth: false,
        timeoutMs: 10_000,
        trackHealth: false,
        logError: false,
      })
      if (raw?.player) {
        const normalizedPlayer = normalizeLeaderboard([raw.player])[0] ?? raw.player
        const normalizedPoints = normalizeScoreHistory(
          raw.scoreHistory ??
            raw.pointsHistory ??
            raw.player.scoreHistory ??
            raw.player.pointsHistory,
        )
        const normalizedRounds = normalizeRoundHistory(
          raw.roundHistory ?? raw.rounds ?? raw.player.roundHistory,
        )

        const fallbackDetails =
          normalizedPoints.length === 0 || normalizedRounds.length === 0
            ? buildPlayerRecordDetails(
                normalizedPlayer,
                overviewFallback?.rounds ?? [],
                overviewFallback?.activityFeed ?? [],
              )
            : null

        const finalPointsHistory =
          normalizedPoints.length > 0
            ? normalizedPoints
            : (fallbackDetails?.pointsHistory ?? [])
        const finalRoundHistory =
          normalizedRounds.length > 0
            ? normalizedRounds
            : fallbackDetails && fallbackDetails.roundHistory.length > 0
              ? fallbackDetails.roundHistory
              : deriveRoundRecordsFromHistory(finalPointsHistory)

        return {
          player: {
            ...normalizedPlayer,
            pointsHistory: finalPointsHistory,
            scoreHistory: finalPointsHistory,
            roundHistory: finalRoundHistory,
          },
          roundHistory: finalRoundHistory,
          pointsHistory: finalPointsHistory,
        }
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markPublicUnsupported(url)
      } else {
        reportError(err, {
          category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
          context: 'Spelerdetails ophalen',
          endpoint: url,
          showBanner: false,
        })
      }
    }
  }

  const overview = overviewFallback ?? (await fetchPublicOverview())
  const found = overview.leaderboard.find((p) => p.id === playerId) ?? null
  if (!found) {
    return { player: null, roundHistory: [], pointsHistory: [] }
  }
  const details = buildPlayerRecordDetails(found, overview.rounds, overview.activityFeed)
  return {
    player: found,
    ...details,
  }
}

const DEFAULT_CHANNELS: StreamChannelStatus[] = [
  {
    platform: 'YOUTUBE',
    label: 'YouTube — GameDay™',
    url: YOUTUBE_CHANNEL_URL,
    channelHandle: 'UCpWJZw_9IhkxYit9y1lpvHQ',
    isLive: false,
  },
  {
    platform: 'TWITCH',
    label: 'Twitch — vicsoffyt',
    url: TWITCH_CHANNEL_URL,
    channelHandle: 'vicsoffyt',
    isLive: false,
  },
]

export async function fetchStreamStatus(): Promise<StreamStatusResponse> {
  if (!unsupportedPublicEndpoints.has('/api/public/stream')) {
    try {
      const raw = await apiRequest<Partial<StreamStatusResponse> | null>('/api/public/stream', {
        method: 'GET',
        auth: false,
        timeoutMs: 10_000,
        trackHealth: false,
        logError: false,
      })

      if (raw) {
        const channels: StreamChannelStatus[] =
          Array.isArray(raw.channels) && raw.channels.length > 0
            ? raw.channels
            : DEFAULT_CHANNELS

        const pastStreams: PastStreamItem[] = Array.isArray(raw.pastStreams) ? raw.pastStreams : []
        const latestStream = raw.latestStream ?? pastStreams[0] ?? null
        const isLive = Boolean(raw.isLive || channels.some((c) => c.isLive))

        return {
          isLive,
          viewerCount: Number(raw.viewerCount ?? 0),
          channels,
          latestStream,
          pastStreams,
          hostSocials: raw.hostSocials ?? DEFAULT_HOST_SOCIALS,
        }
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        markPublicUnsupported('/api/public/stream')
      } else {
        reportError(err, {
          category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
          context: 'Streamstatus ophalen',
          endpoint: '/api/public/stream',
          showBanner: false,
        })
        throw err
      }
    }
  }

  return {
    isLive: false,
    viewerCount: 0,
    channels: DEFAULT_CHANNELS,
    latestStream: null,
    pastStreams: [],
    hostSocials: DEFAULT_HOST_SOCIALS,
  }
}

export async function sendStreamHeartbeat(): Promise<number | null> {
  if (heartbeatEndpointUnavailable) return null

  try {
    const res = await apiRequest<{ viewerCount?: number; activeViewers?: number } | null>(
      '/api/public/stream/heartbeat',
      {
        method: 'POST',
        auth: false,
        timeoutMs: 8_000,
        trackHealth: false,
        logError: false,
        body: {
          viewerId: getViewerSessionId(),
          page: '/livestream',
        },
      },
    )
    if (!res) return null
    const count = res.viewerCount ?? res.activeViewers
    return typeof count === 'number' ? count : null
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
      heartbeatEndpointUnavailable = true
      markPublicUnsupported('/api/public/stream/heartbeat')
    } else {
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Live kijkers-heartbeat',
        endpoint: '/api/public/stream/heartbeat',
        showBanner: false,
      })
    }
    return null
  }
}
