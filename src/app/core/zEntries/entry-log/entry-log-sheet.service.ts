import { inject, Injectable } from '@angular/core';
import { AuthStore } from '../../auth/auth.store';
import { NotificationStore } from '../../system/notifications/notification.store';
import { UiEntryLogSheet } from './entry-log-sheet';
import { EntryLogSheetHostRegistry } from './entry-log-sheet.host';
import { EntryLogSheetStore } from './entry-log-sheet.store';
import {
  EntryLogGame,
  EntryLogSheetOptions,
  EntryLogSheetResult,
} from './entry-log.types';
import { globalHost } from './global-host';

/**
 * API pública da folha de registro (contrato estável para outras telas).
 *
 * ```ts
 * import { EntryLogSheet } from '.../core/zEntries/entry-log/entry-log-sheet.service';
 * const result = await inject(EntryLogSheet).open(game, { status: 'completed' });
 * ```
 *
 * A folha se monta sozinha no `<body>` na primeira abertura; não é preciso
 * declará-la em template (se `<ui-entry-log-sheet />` estiver em um template,
 * ela é usada no lugar). Fechar a folha nunca desfaz o status.
 */
@Injectable({ providedIn: 'root' })
export class EntryLogSheet {
  private readonly store = inject(EntryLogSheetStore);
  private readonly auth = inject(AuthStore);
  private readonly notification = inject(NotificationStore);
  private readonly host = globalHost(
    UiEntryLogSheet,
    inject(EntryLogSheetHostRegistry),
  );

  /** `true` enquanto a folha está aberta. */
  isOpen(): boolean {
    return !!this.store.session();
  }

  /**
   * Abre a folha para um jogo. Com `status`, grava esse status na hora (um
   * toque) e abre já com ele; se o jogo já estiver nesse status, nada é
   * regravado. Resolve ao fechar, com o registro mais recente conhecido.
   * Sem sessão, avisa para entrar e resolve sem abrir; no servidor, não abre.
   */
  open(
    game: EntryLogGame,
    options: EntryLogSheetOptions = {},
  ): Promise<EntryLogSheetResult> {
    const fallback: EntryLogSheetResult = {
      entry: options.entry ?? null,
      detailsSaved: false,
      rating: null,
    };
    if (!this.auth.isAuthenticated() || !this.auth.profile()?.fingerprint) {
      this.notification.show({
        message: 'Entre na sua conta para registrar seus jogos.',
        type: 'info',
      });
      return Promise.resolve(fallback);
    }
    if (!this.host.ensure()) return Promise.resolve(fallback);
    return this.store.open(game, options);
  }

  /** Fecha a folha, se aberta. O que já foi salvo permanece. */
  close(): void {
    this.store.close();
  }
}
