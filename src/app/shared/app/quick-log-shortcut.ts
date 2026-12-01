import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, inject, Injectable, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { QuickLogDialog } from '../../core/zEntries/quick-log/quick-log-dialog.service';

export const QUICK_LOG_PARAM = 'acao';
export const QUICK_LOG_VALUE = 'registrar';

/**
 * Atalho "Registrar" do PWA (`/feed?acao=registrar` no manifesto): ao chegar
 * com esse parâmetro, tira-o da URL (sem nova entrada no histórico) e abre o
 * diálogo global de registro. Só no navegador e só com sessão; sem sessão o
 * parâmetro é apenas removido (a rota protegida cuida do redirecionamento).
 */
@Injectable({ providedIn: 'root' })
export class QuickLogShortcut {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly quickLog = inject(QuickLogDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Liga o tratamento do parâmetro a cada navegação concluída. Chame uma vez. */
  register(destroyRef: DestroyRef) {
    if (!this.isBrowser) return;
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => void this.handle());
  }

  async handle() {
    if (!this.isBrowser) return;
    const tree = this.router.parseUrl(this.router.url);
    if (tree.queryParams[QUICK_LOG_PARAM] !== QUICK_LOG_VALUE) return;

    const queryParams = { ...tree.queryParams };
    delete queryParams[QUICK_LOG_PARAM];
    tree.queryParams = queryParams;
    await this.router.navigateByUrl(tree, { replaceUrl: true });

    await this.auth.ready;
    if (this.auth.isAuthenticated()) this.quickLog.open();
  }
}
