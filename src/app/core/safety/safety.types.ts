export type ReportTargetType =
  | 'review'
  | 'comment'
  | 'entry_comment'
  | 'list'
  | 'profile';

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'hate'
  | 'sexual'
  | 'violence'
  | 'spoiler'
  | 'impersonation'
  | 'other';

export type ReportStatus = 'open' | 'dismissed' | 'removed' | 'resolved';
export type ModerationAction = 'dismiss' | 'remove' | 'resolve';

export type ReportResult = { status: 'received' | 'already_reported' };

export type BlockedProfile = {
  profileId: string;
  gamertag: string;
  avatarUrl: string | null;
  blockedAt: string;
};

export type ModerationQueueItem = {
  targetType: ReportTargetType;
  targetId: string;
  status: ReportStatus;
  reportCount: number;
  reasons: { reason: ReportReason; count: number }[];
  notes: string[];
  firstReportedAt: string;
  lastReportedAt: string;
  reportedExcerpt: string | null;
  decision: {
    status: Exclude<ReportStatus, 'open'>;
    decidedAt: string | null;
    decidedBy: { gamertag: string } | null;
  } | null;
  content: {
    exists: boolean;
    publiclyVisible: boolean;
    title: string | null;
    excerpt: string | null;
    url: string | null;
    author: { $id: string; gamertag: string; avatarUrl: string | null } | null;
  };
};

export type ModerationQueuePage = {
  items: ModerationQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  truncated: boolean;
};

export const REPORT_REASONS: { value: ReportReason; label: string; hint: string }[] = [
  { value: 'spam', label: 'Spam ou propaganda', hint: 'Divulgação repetida, links suspeitos ou golpe.' },
  { value: 'harassment', label: 'Assédio ou ataque pessoal', hint: 'Ofensas, perseguição ou exposição de alguém.' },
  { value: 'hate', label: 'Discurso de ódio', hint: 'Ataques por raça, gênero, orientação, religião ou origem.' },
  { value: 'sexual', label: 'Conteúdo sexual', hint: 'Nudez ou conteúdo sexual explícito.' },
  { value: 'violence', label: 'Violência ou ameaça', hint: 'Ameaças, incentivo à violência ou automutilação.' },
  { value: 'spoiler', label: 'Spoiler sem aviso', hint: 'Revela a história sem marcar o spoiler.' },
  { value: 'impersonation', label: 'Perfil falso', hint: 'Se passa por outra pessoa ou marca.' },
  { value: 'other', label: 'Outro motivo', hint: 'Conte na observação o que aconteceu.' },
];

export const REPORT_REASON_LABEL: Record<ReportReason, string> = Object.fromEntries(
  REPORT_REASONS.map((reason) => [reason.value, reason.label]),
) as Record<ReportReason, string>;

export const REPORT_TARGET_LABEL: Record<ReportTargetType, string> = {
  review: 'Review',
  comment: 'Comentário ou publicação',
  entry_comment: 'Comentário em registro',
  list: 'Lista',
  profile: 'Perfil',
};
