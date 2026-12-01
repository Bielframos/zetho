import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { AuthStore } from '../../auth/auth.store';
import { NotificationStore } from '../../system/notifications/notification.store';
import { globalHost } from '../entry-log/global-host';
import { UiQuickLogDialog } from './quick-log-dialog';
import {
  QuickLogDialogHostRegistry,
  QuickLogDialogStore,
  QuickLogOpenOptions,
} from './quick-log-dialog.store';

/**
 * API pública do diálogo global "Registrar" (contrato estável):
 * buscar o jogo → escolher o status → completar na folha de registro.
 *
 * ```ts
 * import { QuickLogDialog } from '.../core/zEntries/quick-log/quick-log-dialog.service';
 * inject(QuickLogDialog).open();
 * ```
 *
 * Monta-se sozinho no `<body>` na primeira abertura (ou usa
 * `<ui-quick-log-dialog />` se declarado em um template).
 */
@Injectable({ providedIn: 'root' })
export class QuickLogDialog {
  private readonly store = inject(QuickLogDialogStore);
  private readonly auth = inject(AuthStore);
  private readonly notification = inject(NotificationStore);
  private readonly document = inject(DOCUMENT);
  private readonly host = globalHost(
    UiQuickLogDialog,
    inject(QuickLogDialogHostRegistry),
  );

  isOpen(): boolean {
    return !!this.store.session();
  }

  /** Abre o diálogo. Sem sessão, avisa para entrar; no servidor, não faz nada. */
  open(options: QuickLogOpenOptions = {}): void {
    if (!this.auth.isAuthenticated() || !this.auth.profile()?.fingerprint) {
      this.notification.show({
        message: 'Entre na sua conta para registrar seus jogos.',
        type: 'info',
      });
      return;
    }
    if (!this.host.ensure()) return;
    const active = this.document.activeElement;
    this.store.open(options, active instanceof HTMLElement ? active : null);
  }

  close(): void {
    this.store.close();
  }
}
