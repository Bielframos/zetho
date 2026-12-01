import { AcquisitionAnalytics } from '../acquisition/acquisition-analytics.service';
import { Injectable, inject } from '@angular/core';
import { Analytics, logEvent } from '@angular/fire/analytics';
import { ZEntryRow } from '../../types';
import type {
  EntryDetailsPatch,
  EntryDetailsResult,
  EntryGrouping,
} from './zEntries.types';
import { ZEntriesRepository } from './zEntries.repository';

const LEGACY_DETAIL_KEYS = new Set([
  'playedPlatformId',
  'playedPlatform',
  'completionType',
  'playtimeMinutes',
]);

@Injectable({ providedIn: 'root' })
export class ZEntryService {
  private repository = inject(ZEntriesRepository);
  private acquisition = inject(AcquisitionAnalytics);

  /**
   * Opcional de propósito: o Firebase só é provido no bootstrap do browser
   * (`app.config.browser.ts`). Injetar obrigatoriamente derruba com NG0201
   * toda rota que use este serviço no SSR — landing, página de jogo e perfil.
   */
  private analytics = inject(Analytics, { optional: true });
  async getUserEntries(
    userFingerprint: string,
    status: Exclude<ZEntryRow['status'], null | undefined>,
    opts?: { pageSize?: number; offset?: number; group?: EntryGrouping },
  ) {
    return this.repository.findMany(userFingerprint, { status, ...opts });
  }

  async getEntry(userFingerprint: string, gameId: string) {
    return this.repository.findUnique(userFingerprint, gameId);
  }

  async createEntryLog(
    userFingerprint: string,
    gameId: string,
    current: ZEntryRow | null,
    opts:
      | { status: ZEntryRow['status'] | null }
      | { liked?: boolean }
      | { hyped?: boolean }
      | {
          playedPlatformId?: string | null;
          playedPlatform?: string | null;
          completionType?: string | null;
          playtimeMinutes?: number | null;
        },
  ) {
    const ZEntryLog = await this.repository.createLog(
      userFingerprint,
      gameId,
      current,
      opts,
    );

    if ((ZEntryLog as ZEntryRow & { firstGameSaved?: boolean }).firstGameSaved)
      this.acquisition.emit('first_game_saved', { game_id: gameId });

    try {
      if (this.analytics) {
        const analyticsAction =
          'status' in opts ? 'status' : 'hyped' in opts ? 'hyped' : 'liked';

        logEvent(this.analytics, 'user_game_entry_interaction', {
          action: analyticsAction,
          game_id: gameId,
        });
      }
    } catch (e) {
      console.warn('analytics log failed', e);
    }

    return ZEntryLog;
  }

  /**
   * Salva o diário de um jogo (datas, rejogadas, anotação, plataforma, horas e
   * tipo de conclusão) sem tocar no status. Contra uma API que ainda não tem a
   * rota, campos antigos seguem pelo caminho anterior; campos novos falham.
   */
  async saveDetails(
    userFingerprint: string,
    gameId: string,
    current: ZEntryRow | null,
    patch: EntryDetailsPatch,
  ): Promise<EntryDetailsResult> {
    let result: EntryDetailsResult;
    try {
      result = await this.repository.saveDetails(gameId, patch);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const legacyOnly = Object.keys(patch).every((key) =>
        LEGACY_DETAIL_KEYS.has(key),
      );
      if ((status !== 404 && status !== 405) || !legacyOnly) throw error;
      const row = await this.repository.createLog(
        userFingerprint,
        gameId,
        current,
        patch,
      );
      result = {
        entry: { ...current, ...row, gameId, ownerFingerprint: userFingerprint },
        note: null,
      };
    }
    try {
      if (this.analytics)
        logEvent(this.analytics, 'user_game_entry_interaction', {
          action: 'details',
          game_id: gameId,
        });
    } catch (e) {
      console.warn('analytics log failed', e);
    }
    return result;
  }

  getDiary(
    userFingerprint: string,
    opts?: { pageSize?: number; offset?: number },
  ) {
    return this.repository.findDiary(userFingerprint, opts);
  }

  /** Anotações pessoais da própria pessoa; nunca chame para perfis alheios. */
  async getOwnNotes(gameIds: string[]): Promise<Record<string, string>> {
    return this.repository.getNotes(gameIds);
  }

  async getZEntryCount() {
    return this.repository.countEntries();
  }
}
