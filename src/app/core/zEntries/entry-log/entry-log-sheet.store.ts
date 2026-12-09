import { inject, Injectable, signal } from '@angular/core';
import { AuthStore } from '../../auth/auth.store';
import { GameQuickEntryStore } from '../../../shared/ui/game-card/game-quick-entry.store';
import type { GameRow } from '../../games/game.types';
import type { ZEntryRow } from '../zEntries.types';
import {
  EntryLogGame,
  EntryLogSaved,
  EntryLogSheetOptions,
  EntryLogSheetResult,
} from './entry-log.types';

export type EntryLogSession = {
  id: number;
  game: EntryLogGame;
  entry: ZEntryRow | null;
  entryState: 'loading' | 'ready' | 'error';
  statusSave: 'idle' | 'saving' | 'error';
  /** Status pedido na abertura (para tentar de novo após falha). */
  requestedStatus: EntryLogSheetOptions['status'] | null;
  detailsSaved: boolean;
  rating: number | null;
  returnFocus: HTMLElement | null;
};

/** Estado da folha de registro. A API pública é `EntryLogSheet`. */
@Injectable({ providedIn: 'root' })
export class EntryLogSheetStore {
  private readonly auth = inject(AuthStore);
  private readonly quick = inject(GameQuickEntryStore);
  readonly session = signal<EntryLogSession | null>(null);
  private resolve: ((result: EntryLogSheetResult) => void) | null = null;
  private sequence = 0;

  open(
    game: EntryLogGame,
    options: EntryLogSheetOptions = {},
  ): Promise<EntryLogSheetResult> {
    this.close();
    const fingerprint = this.auth.profile()?.fingerprint;
    const provided =
      options.entry &&
      options.entry.gameId === game.$id &&
      options.entry.ownerFingerprint === fingerprint
        ? options.entry
        : null;
    const id = ++this.sequence;
    this.session.set({
      id,
      game,
      entry: provided,
      entryState: provided || options.entry === null ? 'ready' : 'loading',
      statusSave: options.status ? 'saving' : 'idle',
      requestedStatus: options.status ?? null,
      detailsSaved: false,
      rating: null,
      returnFocus: options.returnFocus ?? null,
    });
    const result = new Promise<EntryLogSheetResult>(
      (resolve) => (this.resolve = resolve),
    );
    if (options.status) void this.saveStatus(id);
    else if (!provided && options.entry !== null) void this.loadEntry(id);
    return result;
  }

  /** Repete a gravação do status que falhou. */
  retryStatus() {
    const session = this.session();
    if (session?.requestedStatus && session.statusSave === 'error') {
      this.patch(session.id, { statusSave: 'saving' });
      void this.saveStatus(session.id);
    }
  }

  retryEntry() {
    const session = this.session();
    if (session?.entryState === 'error') {
      this.patch(session.id, { entryState: 'loading' });
      void this.loadEntry(session.id);
    }
  }

  recordSaved(saved: EntryLogSaved) {
    const session = this.session();
    if (!session) return;
    this.quick.remember(saved.entry);
    this.patch(session.id, {
      entry: saved.entry ?? session.entry,
      detailsSaved: session.detailsSaved || saved.detailsSaved,
      rating: saved.rating ?? session.rating,
    });
  }

  /** Fecha sem desfazer nada: o status já gravado permanece. */
  close() {
    const session = this.session();
    const resolve = this.resolve;
    this.resolve = null;
    this.session.set(null);
    resolve?.({
      entry: session?.entry ?? null,
      detailsSaved: session?.detailsSaved ?? false,
      rating: session?.rating ?? null,
    });
  }

  private async saveStatus(id: number) {
    const session = this.session();
    if (!session?.requestedStatus) return;
    try {
      const entry = await this.quick.save(
        session.game as GameRow,
        session.entry,
        session.requestedStatus,
      );
      this.patch(id, { entry, entryState: 'ready', statusSave: 'idle' });
    } catch {
      this.patch(id, { statusSave: 'error', entryState: 'ready' });
    }
  }

  private async loadEntry(id: number) {
    const session = this.session();
    if (!session) return;
    try {
      const entry = await this.quick.load(session.game as GameRow);
      this.patch(id, { entry, entryState: 'ready' });
    } catch {
      this.patch(id, { entryState: 'error' });
    }
  }

  private patch(id: number, changes: Partial<EntryLogSession>) {
    this.session.update((session) =>
      session?.id === id ? { ...session, ...changes } : session,
    );
  }
}
