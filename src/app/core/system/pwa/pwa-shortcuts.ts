import { isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  inject,
  Injectable,
  Injector,
  PLATFORM_ID,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthStore } from '../../auth/auth.store';
import { QuickLogDialog } from '../../zEntries/quick-log/quick-log-dialog.service';

/** Parâmetro usado pelos atalhos do manifesto (`/feed?acao=registrar`). */
export const PWA_SHORTCUT_PARAM = 'acao';

/**
 * Atalhos do ícone instalado que não são uma rota própria. Hoje só
 * "Registrar": abre o diálogo global de registro e limpa o parâmetro da URL,
 * para que voltar/recarregar não abra o diálogo de novo.
 */
@Injectable({ providedIn: 'root' })
export class PwaShortcuts {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  // Resolvido só no navegador, quando o atalho é usado.
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private initialized = false;

  init(): void {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;
    // A navegação inicial pode já ter terminado quando o shell monta.
    void this.handle(this.router.url);
    const navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => void this.handle(event.urlAfterRedirects));
    this.destroyRef.onDestroy(() => navigation.unsubscribe());
  }

  private async handle(url: string) {
    const tree = this.router.parseUrl(url);
    if (tree.queryParams[PWA_SHORTCUT_PARAM] !== 'registrar') return;
    const { [PWA_SHORTCUT_PARAM]: _removed, ...queryParams } = tree.queryParams;
    tree.queryParams = queryParams;
    await this.router.navigateByUrl(tree, { replaceUrl: true });
    await this.auth.ready;
    this.injector.get(QuickLogDialog).open();
  }
}
