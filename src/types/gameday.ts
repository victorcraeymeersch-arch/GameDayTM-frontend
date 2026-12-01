export type UserRole = 'HOST' | 'PLAYER'

export type SecretMissionStatus = 'ACTIVE' | 'COMPLETED' | 'FAILED'

export type RoundStatus = 'UPCOMING' | 'ACTIVE' | 'FINISHED'

export type RoundCategory =
  | 'BOARDGAME'
  | 'PARTY'
  | 'TRIVIA'
  | 'AI_SURVIVAL'
  | 'WIKIPEDIA'
  | 'SPEEDRUN'
  | 'OTHER'
  | (string & {})

export type BuiltInRoundType =
  | 'NONE'
  | 'DEATH_BY_AI'
  | 'WIKIPEDIA_RACE'
  | 'HOT_TAKE_VOTE'
  | (string & {})

export type ActivityType =
  | 'POINTS'
  | 'MONOPOLY'
  | 'POWERUP'
  | 'SABOTAGE'
  | 'ROUND'
  | 'MISSION'
  | 'SUBMISSION'
  | (string & {})

export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: UserRole
  points?: number
  monopolyCash?: number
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
  builtInType?: BuiltInRoundType | null
  scenarioPrompt?: string | null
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
  monopolyCash: number
  role?: UserRole
  activePowerups?: PowerupBadge[]
}

export interface ActivityItem {
  id: string
  type: ActivityType
  title?: string
  message: string
  playerId?: string | null
  playerName?: string | null
  deltaPoints?: number | null
  deltaMonopoly?: number | null
  isSabotage?: boolean
  powerupName?: string | null
  roundTitle?: string | null
  createdAt: string
}

export interface PublicOverviewResponse {
  activeRound: Round | null
  rounds?: Round[]
  leaderboard: LeaderboardPlayer[]
  activityFeed: ActivityItem[]
  serverTime?: string
}

export interface RoundSubmission {
  id: string
  roundId: string
  userId: string
  username?: string
  displayName?: string
  content: string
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
    monopolyCash: number
    secretMission: string | null
    secretMissionStatus: SecretMissionStatus
  }
  activeRound: Round | null
  mySubmission: RoundSubmission | null
  recentActivity: ActivityItem[]
  powerups?: PowerupBadge[]
}

export interface HostPlayerRecord {
  id: string
  username: string
  displayName: string
  role: UserRole
  points: number
  monopolyCash: number
  secretMission: string | null
  secretMissionStatus: SecretMissionStatus
  createdAt?: string
}

export interface AdjustPointsPayload {
  userId: string
  delta: number
  reason: string
}

export interface AdjustMonopolyPayload {
  userId: string
  delta: number
  reason: string
}

export interface SendPowerupPayload {
  userId: string
  name: string
  description: string
  isSabotage: boolean
  pointsDelta?: number
  monopolyDelta?: number
}

export interface UpsertRoundPayload {
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  externalUrl?: string | null
  builtInType?: BuiltInRoundType | null
  scenarioPrompt?: string | null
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
  monopolyCash?: number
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
