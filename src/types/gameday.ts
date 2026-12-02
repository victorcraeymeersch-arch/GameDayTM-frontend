export type UserRole = 'HOST' | 'PLAYER'

export type SecretMissionStatus = 'ACTIVE' | 'COMPLETED' | 'FAILED'

export type RoundStatus = 'UPCOMING' | 'ACTIVE' | 'FINISHED'

export type RoundCategory =
  | 'PARTY'
  | 'MINECRAFT'
  | 'SHOOTER'
  | 'RACING'
  | 'STRATEGY'
  | 'COOP'
  | 'TRIVIA'
  | 'SPEEDRUN'
  | 'EXTERNAL'
  | 'OTHER'
  | (string & {})

export type ActivityType =
  | 'POINTS'
  | 'POWERUP'
  | 'SABOTAGE'
  | 'ROUND'
  | 'MISSION'
  | 'UNDO'
  | (string & {})

export interface SocialLinks {
  youtube?: string
  twitch?: string
  tiktok?: string
  instagram?: string
  discord?: string
  steam?: string
  snapchat?: string
  x?: string
  website?: string
}

export interface GamePreferenceItem {
  game: string
  level?: string
  note?: string
}

export interface AuthUser {
  id: string
  username: string
  displayName: string
  email?: string | null
  role: UserRole
  points?: number
  playerNumber?: number | null
  age?: number | null
  bio?: string | null
  socials?: SocialLinks | null
  gamePreferences?: GamePreferenceItem[] | null
  allowNameChange?: boolean
  pendingDisplayName?: string | null
  secretMission?: string | null
  secretMissionStatus?: SecretMissionStatus
  createdAt?: string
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

export interface ActivationDetails {
  token: string
  email?: string | null
  username?: string | null
  suggestedDisplayName?: string | null
  valid: boolean
  alreadyActivated?: boolean
  expiresAt?: string | null
  message?: string | null
}

export interface ActivateAccountPayload {
  token: string
  displayName: string
  username?: string
  password: string
  acceptedTerms: boolean
  age?: number | null
  bio?: string | null
}

export interface RoundParticipant {
  id: string
  username?: string
  displayName: string
  playerNumber?: number | null
  pointsAwarded?: number | null
  note?: string | null
}

export interface RoundPlayerScore {
  userId: string
  username?: string
  displayName: string
  points: number
  rank?: number | null
  note?: string | null
}

export interface Round {
  id: string
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  gameUrl?: string | null
  externalUrl?: string | null
  lobbyUrl?: string | null
  roomCode?: string | null
  rules?: string | null
  instructions?: string | null
  pointsDistribution?: string | null
  participantIds?: string[]
  participants?: RoundParticipant[]
  playerScores?: RoundPlayerScore[]
  durationSeconds?: number | null
  remainingSeconds?: number | null
  startedAt?: string | null
  endsAt?: string | null
  endedAt?: string | null
  pointsMultiplier?: number | null
  multiplier?: number | null
  mvpUserId?: string | null
  mvpDisplayName?: string | null
  mvpPoints?: number | null
  createdAt?: string
  updatedAt?: string
}

export interface GameTemplate {
  id: string
  title: string
  category: RoundCategory
  description: string
  rules?: string | null
  gameUrl?: string | null
  pointsDistribution?: string | null
  suggestedPlayers?: number | null
  createdAt?: string
  updatedAt?: string
}

export interface PlayerRoundRecord {
  roundId: string
  roundTitle: string
  category?: string
  points: number
  pointsDelta?: number
  cumulativePoints?: number
  cumulativeScore?: number
  durationSeconds?: number | null
  playedAt?: string | null
  rank?: number | null
  isMvp?: boolean
  note?: string | null
}

export interface PointsHistoryPoint {
  label: string
  points: number
  cumulativeScore?: number
  delta?: number
  pointsDelta?: number
  roundTitle?: string
  roundId?: string | null
  category?: string | null
  type?: string | null
  timestamp?: string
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
  playerNumber: number
  rank: number
  points: number
  age?: number | null
  bio?: string | null
  socials?: SocialLinks | null
  gamePreferences?: GamePreferenceItem[] | null
  previousRank?: number | null
  trendDelta?: number | null
  role?: UserRole
  activePowerups?: PowerupBadge[]
  roundHistory?: PlayerRoundRecord[]
  pointsHistory?: PointsHistoryPoint[]
  scoreHistory?: PointsHistoryPoint[]
  createdAt?: string | null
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
  rounds: Round[]
  leaderboard: LeaderboardPlayer[]
  activityFeed: ActivityItem[]
  viewerCount?: number | null
  serverTime?: string
}

export interface StreamChannelStatus {
  platform: 'YOUTUBE' | 'TWITCH'
  label: string
  url: string
  channelHandle: string
  isLive: boolean
  streamTitle?: string | null
  videoId?: string | null
  embedUrl?: string | null
}

export interface PastStreamItem {
  id: string
  title: string
  platform: 'YOUTUBE' | 'TWITCH'
  videoId?: string | null
  url: string
  embedUrl?: string | null
  date: string
  durationLabel?: string | null
}

export interface StreamStatusResponse {
  isLive: boolean
  viewerCount: number
  channels: StreamChannelStatus[]
  latestStream: PastStreamItem | null
  pastStreams: PastStreamItem[]
  hostSocials?: SocialLinks | null
}

export interface PlayerDashboardData {
  player: {
    id: string
    username: string
    displayName: string
    email?: string | null
    playerNumber?: number | null
    role: UserRole
    rank: number
    points: number
    age?: number | null
    bio?: string | null
    socials?: SocialLinks | null
    gamePreferences?: GamePreferenceItem[] | null
    allowNameChange?: boolean
    pendingDisplayName?: string | null
    secretMission: string | null
    secretMissionStatus: SecretMissionStatus
  }
  activeRound: Round | null
  roundHistory: PlayerRoundRecord[]
  pointsHistory: PointsHistoryPoint[]
  scoreHistory?: PointsHistoryPoint[]
  standings: LeaderboardPlayer[]
  recentActivity: ActivityItem[]
  powerups?: PowerupBadge[]
}

export interface UpdateProfilePayload {
  displayName?: string
  username?: string
  age?: number | null
  bio?: string | null
  socials?: SocialLinks
  gamePreferences?: GamePreferenceItem[]
}

export type InviteMailStatus = 'SENT' | 'NOT_CONFIGURED' | 'FAILED'

export interface HostPlayerRecord {
  id: string
  username: string
  displayName: string
  email?: string | null
  playerNumber?: number | null
  role: UserRole
  points: number
  age?: number | null
  bio?: string | null
  socials?: SocialLinks | null
  allowNameChange: boolean
  pendingDisplayName?: string | null
  activated?: boolean
  activationLink?: string | null
  emailSent?: boolean
  emailStatus?: InviteMailStatus | string | null
  emailError?: string | null
  emailSentAt?: string | null
  secretMission: string | null
  secretMissionStatus: SecretMissionStatus
  createdAt?: string
}

export interface NameChangeRequest {
  id: string
  userId: string
  username: string
  currentDisplayName: string
  requestedDisplayName: string
  requestedAt: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
}

export interface AdjustPointsPayload {
  userId: string
  delta: number
  reason: string
  roundId?: string
}

export interface UpsertRoundPayload {
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  gameUrl?: string | null
  externalUrl?: string | null
  lobbyUrl?: string | null
  roomCode?: string | null
  rules?: string | null
  instructions?: string | null
  pointsDistribution?: string | null
  participantIds?: string[]
  durationSeconds?: number | null
  pointsMultiplier?: number | null
  multiplier?: number | null
}

export interface UpsertTemplatePayload {
  title: string
  category: RoundCategory
  description: string
  rules?: string | null
  gameUrl?: string | null
  pointsDistribution?: string | null
  suggestedPlayers?: number | null
}

export interface InvitePlayerPayload {
  email: string
  displayName?: string
  username?: string
  secretMission?: string
  points?: number
}

export interface InvitePlayerResponse {
  player: HostPlayerRecord
  activationLink?: string | null
  activationToken?: string | null
  emailSent?: boolean
  emailStatus?: InviteMailStatus | string | null
  emailError?: string | null
  message?: string | null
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
