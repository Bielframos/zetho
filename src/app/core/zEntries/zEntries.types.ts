import type { GameWithEntry } from '../games/game.types';
import {
  StoredList,
  StoredRow,
} from '../../shared/infra/appwrite/appwrite.types';

type ZEntry = {
  gameId: string;
  liked?: boolean;
  hyped?: boolean;
  status?: 'completed' | 'backlog' | 'dropped' | 'playing' | 'wishlist' | null;
  statusChangedAt?: string | null;
  /** Dia civil gravado à meia-noite UTC: use `diaryDay()` (AAAA-MM-DD), nunca o fuso local. */
  startedAt?: string | null;
  /** Dia civil gravado à meia-noite UTC: use `diaryDay()` (AAAA-MM-DD), nunca o fuso local. */
  finishedAt?: string | null;
  replays?: number | null;
  playedPlatformId?: string | null;
  playedPlatform?: string | null;
  completionType?: string | null;
  playtimeMinutes?: number | null;
  prevState?: string;
  ownerFingerprint: string;
  likedEver?: boolean;
  likeEver?: boolean;
  maxStatusReached?: ZEntry['status'];
  likeCount?: number;
  commentCount?: number;
};

type ZEntryRow = StoredRow<ZEntry>;
type ZEntryList = StoredList<ZEntryRow>;

export type { ZEntry, ZEntryList, ZEntryRow };

export type EntryGrouping =
  | 'release-year'
  | 'alphabetical'
  | 'none';
export type ProfileEntry = ZEntryRow & {
  game: GameWithEntry;
  groupKey: string;
};
export type RecordFilters = {
  pageSize?: number;
  offset?: number;
  q?: string;
  entryId?: string;
};
export type ProfileEntriesPage = { rows: ProfileEntry[]; total: number };

/**
 * Escrita explícita do diário (`PATCH social/entries/:gameId`): campo ausente
 * não muda, `null` limpa. Datas em `AAAA-MM-DD`. Nunca altera o status.
 */
export type EntryDetailsPatch = {
  startedAt?: string | null;
  finishedAt?: string | null;
  replays?: number | null;
  /** Anotação pessoal (até 500 caracteres), visível só para a própria pessoa. */
  note?: string | null;
  playedPlatformId?: string | null;
  playedPlatform?: string | null;
  completionType?: string | null;
  playtimeMinutes?: number | null;
};
export type EntryDetailsResult = {
  entry: Partial<ZEntry> & Pick<ZEntry, 'gameId' | 'ownerFingerprint'>;
  note: string | null;
};

/** Linha do diário público (`GET profile/:fingerprint/diary`); sem anotação. */
export type DiaryRow = {
  $id: string;
  gameId: string;
  status: 'completed' | 'playing';
  kind: 'completed' | 'started';
  /** Dia civil `AAAA-MM-DD` da linha do tempo, ou `null` sem data. */
  date: string | null;
  dateSource: 'finished' | 'started' | 'status' | null;
  /** `AAAA-MM` ou `unknown`. */
  monthKey: string;
  startedAt: string | null;
  finishedAt: string | null;
  replays: number | null;
  playtimeMinutes: number | null;
  completionType: string | null;
  playedPlatformId: string | null;
  playedPlatform: string | null;
  platformName: string | null;
  rating: number | null;
  game: {
    $id: string;
    name: string;
    slug: string;
    releaseYear: string | null;
    coverUrl: string | null;
  };
};
export type DiaryPage = { rows: DiaryRow[]; total: number };

export const ENTRY_NOTE_MAX_LENGTH = 500;
export const ENTRY_MAX_REPLAYS = 999;

/** Dia civil (AAAA-MM-DD) de uma data do diário, sem conversão de fuso. */
export function diaryDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}
