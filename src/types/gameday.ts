export type UserRole = 'HOST' | 'PLAYER'

export type SecretMissionStatus = 'ACTIVE' | 'COMPLETED' | 'FAILED'

export type RoundStatus = 'UPCOMING' | 'ACTIVE' | 'FINISHED'

export type RoundCategory =
  | 'PARTY'
  | 'AI_SURVIVAL'
  | 'WIKIPEDIA'
  | 'TRIVIA'
  | 'MINIGAME'
  | 'EXTERNAL'
  | 'SPEEDRUN'
  | 'OTHER'
  | (string & {})

export type BuiltInRoundType =
  | 'NONE'
  | 'DEATH_BY_AI'
  | 'WIKIPEDIA_RACE'
  | 'HOT_TAKE_VOTE'
  | 'TRIVIA'
  | 'REACTION_TEST'
  | 'REACTION_SCORE'
  | 'NUMBER_DUEL'
  | 'EMBED_URL'
  | 'CUSTOM'
  | (string & {})

export type ActivityType =
  | 'POINTS'
  | 'POWERUP'
  | 'SABOTAGE'
  | 'ROUND'
  | 'MISSION'
  | 'SUBMISSION'
  | 'UNDO'
  | (string & {})

export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: UserRole
  points?: number
  secretMission?: string | null
  secretMissionStatus?: SecretMissionStatus
}

export interface StoredSession {
  token: string
  expiresAt: string
  user: AuthUser
}

export interface LoginCredentials {
  username: string
  password: string
}

export interface LoginResponse {
  token: string
  expiresAt?: string
  user: AuthUser
}

export interface Round {
  id: string
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  externalUrl?: string | null
  embedUrl?: string | null
  builtInType?: BuiltInRoundType | null
  scenarioPrompt?: string | null
  rules?: string | null
  instructions?: string | null
  durationSeconds?: number | null
  remainingSeconds?: number | null
  startedAt?: string | null
  endsAt?: string | null
  pointsMultiplier?: number | null
  multiplier?: number | null
  submissionCount?: number | null
  submittedCount?: number | null
  totalPlayers?: number | null
  participantCount?: number | null
  autoScoreMode?: string | null
  order?: number
  createdAt?: string
  updatedAt?: string
}

export interface PowerupBadge {
  id: string
  name: string
  description?: string
  isSabotage: boolean
  createdAt?: string
}

export interface LeaderboardPlayer {
  id: string
  username: string
  displayName: string
  rank: number
  points: number
  previousRank?: number | null
  trendDelta?: number | null
  roundPoints?: number | null
  activeRoundPoints?: number | null
  role?: UserRole
  activePowerups?: PowerupBadge[]
}

export interface RoundStandingEntry {
  userId: string
  username?: string
  displayName: string
  rank: number
  score: number
  activeRoundPoints?: number | null
  metricLabel?: string | null
  note?: string | null
  status?: string | null
}

export interface ActivityItem {
  id: string
  type: ActivityType
  title?: string
  message: string
  playerId?: string | null
  playerName?: string | null
  deltaPoints?: number | null
  isSabotage?: boolean
  powerupName?: string | null
  roundId?: string | null
  roundTitle?: string | null
  canUndo?: boolean
  undone?: boolean
  createdAt: string
}

export interface PublicOverviewResponse {
  activeRound: Round | null
  rounds?: Round[]
  leaderboard: LeaderboardPlayer[]
  roundStandings: RoundStandingEntry[]
  activityFeed: ActivityItem[]
  submissionCount?: number | null
  totalPlayers?: number | null
  serverTime?: string
}

export interface PublicGameDetailResponse {
  round: Round | null
  rounds: Round[]
  standings: RoundStandingEntry[]
  leaderboard: LeaderboardPlayer[]
  publicSubmissions: RoundSubmission[]
  activityFeed: ActivityItem[]
  submissionCount?: number | null
  totalPlayers?: number | null
}

export interface RoundSubmission {
  id: string
  roundId: string
  userId: string
  username?: string
  displayName?: string
  content: string
  scoreMetric?: number | null
  pointsAwarded?: number | null
  hostNote?: string | null
  createdAt: string
  updatedAt?: string
}

export interface PlayerDashboardData {
  player: {
    id: string
    username: string
    displayName: string
    role: UserRole
    rank: number
    points: number
    secretMission: string | null
    secretMissionStatus: SecretMissionStatus
  }
  activeRound: Round | null
  mySubmission: RoundSubmission | null
  roundStandings: RoundStandingEntry[]
  recentActivity: ActivityItem[]
  powerups?: PowerupBadge[]
  submissionCount?: number | null
  totalPlayers?: number | null
}

export interface HostPlayerRecord {
  id: string
  username: string
  displayName: string
  role: UserRole
  points: number
  secretMission: string | null
  secretMissionStatus: SecretMissionStatus
  createdAt?: string
}

export interface AdjustPointsPayload {
  userId: string
  delta: number
  reason: string
  roundId?: string
}

export interface SendPowerupPayload {
  userId: string
  name: string
  description: string
  isSabotage: boolean
  pointsDelta?: number
}

export interface UpsertRoundPayload {
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  externalUrl?: string | null
  embedUrl?: string | null
  builtInType?: BuiltInRoundType | null
  scenarioPrompt?: string | null
  rules?: string | null
  instructions?: string | null
  durationSeconds?: number | null
  pointsMultiplier?: number | null
  multiplier?: number | null
}

export interface GradeSubmissionPayload {
  submissionId: string
  pointsAwarded: number
  hostNote?: string
}

export interface CreatePlayerPayload {
  username: string
  displayName: string
  password: string
  secretMission?: string
  points?: number
}

export interface UpdateMissionPayload {
  userId: string
  secretMission?: string
  secretMissionStatus: SecretMissionStatus
  bonusPoints?: number
}

export interface ResetPasswordPayload {
  userId: string
  password: string
}
