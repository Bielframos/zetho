import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** Intervalo mínimo entre verificações de versão disparadas pelo foco da aba. */
export const PWA_UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

export type PwaUpdateState = 'idle' | 'ready' | 'broken';

/**
 * Aviso de nova versão do app.
 *
 * O service worker baixa a versão nova em segundo plano; aqui só avisamos e
 * recarregamos quando a pessoa aceitar — nunca no meio do que ela está fazendo.
 * Sem service worker (desenvolvimento, SSR, navegador sem suporte) fica inerte.
 */
@Injectable({ providedIn: 'root' })
export class PwaUpdateStore {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly document = inject(DOCUMENT);
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private initialized = false;
  private lastCheckAt = 0;
  private readonly stateSignal = signal<PwaUpdateState>('idle');
  private readonly postponed = signal(false);
  private readonly applying = signal(false);

  readonly state = this.stateSignal.asReadonly();
  readonly postponedByUser = this.postponed.asReadonly();
  readonly reloading = this.applying.asReadonly();

  init(): void {
    if (!this.isBrowser || this.initialized || !this.updates?.isEnabled) return;
    this.initialized = true;
    const updates = this.updates;
    this.lastCheckAt = Date.now();

    const versions = updates.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY' && this.stateSignal() !== 'broken') {
        this.stateSignal.set('ready');
      }
    });
    const unrecoverable = updates.unrecoverable.subscribe(() => {
      this.stateSignal.set('broken');
      this.postponed.set(false);
    });

    const onVisibility = () => {
      if (this.document.visibilityState !== 'visible') return;
      if (Date.now() - this.lastCheckAt < PWA_UPDATE_CHECK_INTERVAL_MS) return;
      this.lastCheckAt = Date.now();
      updates.checkForUpdate().catch(() => undefined);
    };
    this.document.addEventListener('visibilitychange', onVisibility);

    this.destroyRef.onDestroy(() => {
      versions.unsubscribe();
      unrecoverable.unsubscribe();
      this.document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  /** Só com consentimento: ativa a versão nova e recarrega a página. */
  async reload(): Promise<void> {
    if (this.applying()) return;
    this.applying.set(true);
    try {
      if (this.stateSignal() === 'ready') {
        await this.updates?.activateUpdate().catch(() => false);
      }
    } finally {
      this.document.defaultView?.location.reload();
    }
  }

  postpone(): void {
    if (this.stateSignal() === 'ready') this.postponed.set(true);
  }
}
