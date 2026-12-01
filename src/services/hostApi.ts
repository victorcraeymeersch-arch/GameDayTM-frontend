import { apiRequest } from '@/services/apiClient'
import type {
  AdjustMonopolyPayload,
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
    },
  })
}

export async function adjustMonopolyCash(payload: AdjustMonopolyPayload): Promise<unknown> {
  return apiRequest('/api/host/monopoly', {
    method: 'POST',
    auth: true,
    body: {
      userId: payload.userId,
      playerId: payload.userId,
      delta: payload.delta,
      amount: payload.delta,
      reason: payload.reason.trim(),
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
      monopolyDelta: payload.monopolyDelta ?? 0,
    },
  })
}

export async function fetchHostRounds(): Promise<Round[]> {
  const res = await apiRequest<Round[] | { rounds?: Round[] } | null>('/api/host/rounds', {
    method: 'GET',
    auth: true,
  })
  if (!res) return []
  return Array.isArray(res) ? res : Array.isArray(res.rounds) ? res.rounds : []
}

export async function createHostRound(payload: UpsertRoundPayload): Promise<Round> {
  return apiRequest<Round>('/api/host/rounds', {
    method: 'POST',
    auth: true,
    body: {
      ...payload,
      externalUrl: payload.externalUrl?.trim() || null,
      scenarioPrompt: payload.scenarioPrompt?.trim() || null,
      builtInType: payload.builtInType || 'NONE',
    },
  })
}

export async function updateHostRound(
  roundId: string,
  payload: Partial<UpsertRoundPayload>,
): Promise<Round> {
  return apiRequest<Round>(`/api/host/rounds/${encodeURIComponent(roundId)}`, {
    method: 'PATCH',
    auth: true,
    body: payload,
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
      monopolyCash: payload.monopolyCash ?? 1500,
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
  return apiRequest(`/api/host/players/${encodeURIComponent(payload.userId)}/reset-password`, {
    method: 'POST',
    auth: true,
    body: {
      password: payload.password,
    },
  })
}
