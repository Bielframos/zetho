import { Injectable, inject } from '@angular/core';
import { SocialApi } from '../../shared/infra/social-api';
import {
  DiaryPage,
  EntryDetailsPatch,
  EntryDetailsResult,
  EntryGrouping,
  RecordFilters,
  ProfileEntriesPage,
  ZEntryRow,
} from './zEntries.types';
import { appwrite, Query } from '../../shared/infra/appwrite/appwrite.client';

const Z_ENTRIES_READ_TABLE_ID = 'z_entries_read';

@Injectable({ providedIn: 'root' })
export class ZEntriesRepository {
  private readonly api = inject(SocialApi);

  async createLog(
    userFingerprint: string,
    gameId: string,
    current: ZEntryRow | null,
    opts?: {
      status?: ZEntryRow['status'] | null;
      liked?: boolean;
      hyped?: boolean;
      playedPlatformId?: string | null;
      playedPlatform?: string | null;
      completionType?: string | null;
      playtimeMinutes?: number | null;
    },
  ) {
    const data = { gameId, ...opts };

    return this.api.request<ZEntryRow>('social/entries', 'POST', data);
  }

  /** Diário de um jogo já registrado; nunca altera o status. */
  saveDetails(gameId: string, patch: EntryDetailsPatch) {
    return this.api.request<EntryDetailsResult>(
      `social/entries/${encodeURIComponent(gameId)}`,
      'PATCH',
      patch,
    );
  }

  /** Anotações pessoais da pessoa autenticada (só as dela). */
  async getNotes(gameIds: string[]): Promise<Record<string, string>> {
    const ids = [...new Set(gameIds)].slice(0, 100);
    if (!ids.length) return {};
    const params = new URLSearchParams({ gameIds: ids.join(',') });
    const response = await this.api.request<{ notes: Record<string, string> }>(
      `social/entries/notes?${params}`,
      'GET',
    );
    return response?.notes ?? {};
  }

  async findUnique(userFingerprint: string, gameId: string) {
    const zEntries = await appwrite.databases.listRows<ZEntryRow>({
      databaseId: 'app',
      tableId: Z_ENTRIES_READ_TABLE_ID,
      queries: [
        Query.equal('ownerFingerprint', userFingerprint),
        Query.equal('gameId', gameId),
        Query.limit(1),
      ],
    });

    return zEntries.rows[0] ?? null;
  }

  async findMany(
    userFingerprint: string,
    opts?: RecordFilters & {
      status: Exclude<ZEntryRow['status'], null | undefined> | 'all' | 'library';
      group?: EntryGrouping;
    },
  ) {
    const params = new URLSearchParams({
      status: opts?.status ?? 'completed',
      group: opts?.group ?? 'none',
      limit: String(opts?.pageSize ?? 32),
      offset: String(opts?.offset ?? 0),
      ...(opts?.q && { q: opts.q }),
      ...(opts?.entryId && { entryId: opts.entryId }),
    });
    return this.api.requestPublic<ProfileEntriesPage>(
      `profile/${encodeURIComponent(userFingerprint)}/entries?${params}`,
    );
  }

  /** Diário público de um perfil (zerados e iniciados, mais recentes primeiro). */
  findDiary(
    userFingerprint: string,
    opts: RecordFilters = {},
  ) {
    const params = new URLSearchParams({
      limit: String(opts.pageSize ?? 30),
      offset: String(opts.offset ?? 0),
      ...(opts.q && { q: opts.q }),
      ...(opts.entryId && { entryId: opts.entryId }),
    });
    return this.api.requestPublic<DiaryPage>(
      `profile/${encodeURIComponent(userFingerprint)}/diary?${params}`,
    );
  }

  async countEntries() {
    const response = await appwrite.databases.listRows<ZEntryRow>({
      databaseId: 'app',
      tableId: Z_ENTRIES_READ_TABLE_ID,
      queries: [Query.select(['$id']), Query.limit(1)],
    });

    return response.total;
  }
}
