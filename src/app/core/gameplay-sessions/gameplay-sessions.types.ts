export type ParticipantStatus =
  | 'pending'
  | 'invited'
  | 'confirmed'
  | 'declined'
  | 'rejected'
  | 'removed'
  | 'cancelled'
  | 'left';
export type SessionStatus = 'scheduled' | 'active' | 'completed' | 'cancelled';
export type SessionPrivacy = 'closed' | 'public';
export type SessionPlatform =
  | 'Crossplay'
  | 'PC'
  | 'PlayStation'
  | 'Xbox'
  | 'Switch';

export interface SessionParticipant {
  $id: string;
  sessionId?: string;
  profileId: string;
  profile: {
    $id: string;
    gamertag: string;
    avatarUrl?: string;
  } | null;
  status: ParticipantStatus;
  isHost?: boolean;
  invitedAt?: string;
  respondedAt?: string | null;
}

export interface GameplaySession {
  $id: string;
  hostProfileId: string;
  gameId: string;
  gameName: string;
  gameCoverUrl?: string;
  title: string;
  description?: string;
  scheduledAt: string;
  privacy: SessionPrivacy;
  maxPlayers: number;
  confirmedCount: number;
  status: SessionStatus;
  tags?: string[];
  /** Só vem para o anfitrião e confirmados; nunca na página pública. */
  voiceUrl?: string | null;
  host?: {
    $id: string;
    gamertag: string;
    avatarUrl?: string;
  } | null;
  participants?: SessionParticipant[];
  myParticipantStatus?: ParticipantStatus;
  $createdAt: string;
  $updatedAt?: string;
}

export type ParticipantAction =
  | 'approve'
  | 'reject'
  | 'remove'
  | 'cancel_invite';

export interface CreateSessionDto {
  gameId: string;
  gameName?: string;
  gameCoverUrl?: string;
  title: string;
  description?: string;
  scheduledAt: string;
  privacy: SessionPrivacy;
  maxPlayers: number;
  invitedProfileIds?: string[];
  tags?: string[];
  voiceUrl?: string;
}

/** Campos que o anfitrião pode alterar; `null` remove descrição ou link. */
export interface UpdateSessionDto {
  title?: string;
  description?: string | null;
  scheduledAt?: string;
  maxPlayers?: number;
  tags?: string[];
  voiceUrl?: string | null;
}

export interface CreatedSessionResult {
  $id: string;
  invitedCount?: number;
  invitationsFailed?: boolean;
}

export type SessionFilter =
  | 'all'
  | 'my_sessions'
  | 'invites'
  | 'public'
  | 'joined'
  | 'private';

/** Próximas: agendadas e em andamento. Passadas: concluídas e canceladas. */
export type SessionTimeframe = 'upcoming' | 'past';

/** Recortes aceitos por `GET api/gameplay-sessions?type=`. */
export type SessionListType =
  | 'public'
  | 'my_sessions'
  | 'invites'
  | 'all'
  | 'hosted'
  | 'joined'
  | 'private';

export interface SessionListPage {
  rows: GameplaySession[];
  total: number;
  hasMore: boolean;
}
