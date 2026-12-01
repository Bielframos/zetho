import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthStore } from '../../auth/auth.store';
import { safeLocalStorage } from '../../../utils/platform-storage';

/**
 * Evento `beforeinstallprompt` (Chromium). Não faz parte do lib.dom do
 * TypeScript, então descrevemos só o que usamos.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PWA_INSTALL_DISMISSED_KEY = 'zetho:pwa-install-dismissed-at';
/** Depois de dispensado, o convite só volta após esse intervalo. */
export const PWA_INSTALL_DISMISS_MS = 90 * 24 * 60 * 60 * 1000;
/** Páginas visitadas na aba antes de convidar (engajamento mínimo). */
export const PWA_INSTALL_MIN_PAGES = 3;

/**
 * Convite discreto para instalar o Zetho como app.
 *
 * Só existe quando o navegador entrega `beforeinstallprompt` (ou seja, é
 * compatível e o app ainda não está instalado). O convite espera algum
 * engajamento — pessoa logada que já navegou por algumas páginas — e some por
 * {@link PWA_INSTALL_DISMISS_MS} quando dispensado. No servidor não faz nada.
 */
@Injectable({ providedIn: 'root' })
export class PwaInstallStore {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private initialized = false;
  private readonly available = signal(false);
  private readonly pagesVisited = signal(0);
  private readonly dismissed = signal(false);
  private readonly prompting = signal(false);

  /** Convite visível agora. */
  readonly canShowInvite = computed(
    () =>
      this.available() &&
      !this.dismissed() &&
      this.auth.isAuthenticated() &&
      this.pagesVisited() >= PWA_INSTALL_MIN_PAGES,
  );
  readonly installing = this.prompting.asReadonly();

  init(): void {
    if (!this.isBrowser || this.initialized) return;
    const window = this.document.defaultView;
    if (!window) return;
    this.initialized = true;

    this.dismissed.set(this.wasDismissedRecently());
    if (this.isStandalone(window)) return;

    const onBeforeInstall = (event: Event) => {
      // Impede o mini-infobar automático: o convite aparece no nosso tempo.
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.available.set(true);
    };
    const onInstalled = () => {
      this.deferredPrompt = null;
      this.available.set(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.pagesVisited.update((count) => count + 1));

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      navigation.unsubscribe();
    });
  }

  async install(): Promise<void> {
    const prompt = this.deferredPrompt;
    if (!prompt || this.prompting()) return;
    this.prompting.set(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      // O evento só pode ser usado uma vez; o navegador reenvia se fizer sentido.
      this.deferredPrompt = null;
      this.available.set(false);
      if (choice.outcome === 'dismissed') this.rememberDismissal();
    } catch {
      this.deferredPrompt = null;
      this.available.set(false);
    } finally {
      this.prompting.set(false);
    }
  }

  dismiss(): void {
    this.rememberDismissal();
  }

  private rememberDismissal() {
    this.dismissed.set(true);
    safeLocalStorage.setItem(PWA_INSTALL_DISMISSED_KEY, String(Date.now()));
  }

  private wasDismissedRecently(): boolean {
    const raw = Number(safeLocalStorage.getItem(PWA_INSTALL_DISMISSED_KEY));
    return Number.isFinite(raw) && raw > 0
      ? Date.now() - raw < PWA_INSTALL_DISMISS_MS
      : false;
  }

  private isStandalone(window: Window): boolean {
    try {
      return (
        window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (window.navigator as Navigator & { standalone?: boolean })
          .standalone === true
      );
    } catch {
      return false;
    }
  }
}
