import { isPlatformBrowser } from '@angular/common';
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  InjectionToken,
  Injector,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { SocialApi } from '../../../../shared/infra/social-api';
import { AuthStore } from '../../../auth/auth.store';
import { InAppNotificationStore } from '../in-app-notification.store';

export type PushDeviceState = 'unsupported' | 'off' | 'on' | 'denied';

const SUBSCRIBE_PATH = 'api/notifications/push/subscriptions';
const REMOVE_PATH = 'api/notifications/push/subscriptions/remove';

/** Chave pública VAPID do bundle (`PUBLIC_WEB_PUSH_PUBLIC_KEY`); vazia = sem push. */
export const WEB_PUSH_PUBLIC_KEY = new InjectionToken<string>(
  'WEB_PUSH_PUBLIC_KEY',
  {
    providedIn: 'root',
    factory: () =>
      (
        (environment as { webPushPublicKey?: string }).webPushPublicKey ?? ''
      ).trim(),
  },
);

/**
 * Push neste aparelho. Só existe no navegador, com service worker ativo, a
 * API de notificações e a chave pública configurada; caso contrário o estado
 * é `unsupported` e a interface esconde o recurso.
 *
 * Ao sair da conta, a inscrição do aparelho é cancelada no navegador (o
 * servidor a remove no próximo envio, que volta como expirado), para que a
 * conta anterior não continue recebendo avisos aqui.
 */
@Injectable({ providedIn: 'root' })
export class PushDeviceStore {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly swPush = inject(SwPush, { optional: true });
  private readonly api = inject(SocialApi);
  private readonly publicKey = inject(WEB_PUSH_PUBLIC_KEY);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private initialized = false;
  private lastUserId: string | null = null;

  private readonly stateSignal = signal<PushDeviceState>('unsupported');
  private readonly busySignal = signal(false);
  readonly state = this.stateSignal.asReadonly();
  readonly busy = this.busySignal.asReadonly();
  readonly supported = computed(() => this.stateSignal() !== 'unsupported');

  /** Navegador compatível e app configurado para push. */
  canUsePush(): boolean {
    return (
      this.isBrowser &&
      !!this.swPush?.isEnabled &&
      !!this.publicKey &&
      typeof Notification !== 'undefined'
    );
  }

  init(): void {
    if (this.initialized || !this.canUsePush()) return;
    this.initialized = true;
    const swPush = this.swPush!;
    this.stateSignal.set(this.permissionDenied() ? 'denied' : 'off');

    const subscription = swPush.subscription.subscribe((current) => {
      if (this.permissionDenied()) this.stateSignal.set('denied');
      else this.stateSignal.set(current ? 'on' : 'off');
    });
    // Push recebido com o app aberto: atualiza o painel e o contador na hora.
    const messages = swPush.messages.subscribe(() => {
      if (this.lastUserId)
        void this.injector.get(InAppNotificationStore).loadNotifications();
    });
    this.destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      messages.unsubscribe();
    });

    const auth = this.injector.get(AuthStore);
    effect(
      () => {
        const userId = auth.user()?.$id ?? null;
        untracked(() => void this.onSessionChange(userId));
      },
      { injector: this.injector },
    );
  }

  async enable(): Promise<void> {
    if (!this.canUsePush() || this.busySignal()) return;
    this.busySignal.set(true);
    try {
      let subscription: PushSubscription;
      try {
        subscription = await this.swPush!.requestSubscription({
          serverPublicKey: this.publicKey,
        });
      } catch (error) {
        if (this.permissionDenied()) {
          this.stateSignal.set('denied');
          return;
        }
        throw error;
      }
      try {
        await this.register(subscription);
      } catch (error) {
        // Sem registro no servidor, a inscrição local não serve para nada.
        await this.swPush!.unsubscribe().catch(() => undefined);
        throw error;
      }
      this.stateSignal.set('on');
    } finally {
      this.busySignal.set(false);
    }
  }

  async disable(): Promise<void> {
    if (!this.canUsePush() || this.busySignal()) return;
    this.busySignal.set(true);
    try {
      const current = await this.currentSubscription();
      if (current)
        await this.api.request(REMOVE_PATH, 'POST', {
          endpoint: current.endpoint,
        });
      await this.swPush!.unsubscribe().catch(() => undefined);
      this.stateSignal.set(this.permissionDenied() ? 'denied' : 'off');
    } finally {
      this.busySignal.set(false);
    }
  }

  private async onSessionChange(userId: string | null) {
    const previous = this.lastUserId;
    this.lastUserId = userId;
    if (previous && !userId) {
      // Saiu da conta: este aparelho deixa de receber os avisos dela.
      await this.swPush?.unsubscribe().catch(() => undefined);
      return;
    }
    if (!userId || userId === previous) return;
    // Entrou (ou trocou de conta): a inscrição existente passa para a sessão.
    const current = await this.currentSubscription();
    if (current) await this.register(current).catch(() => undefined);
  }

  private async register(subscription: PushSubscription) {
    const json = subscription.toJSON();
    await this.api.request(SUBSCRIBE_PATH, 'POST', {
      endpoint: subscription.endpoint,
      keys: { p256dh: json.keys?.['p256dh'], auth: json.keys?.['auth'] },
    });
  }

  private async currentSubscription() {
    try {
      return await firstValueFrom(this.swPush!.subscription);
    } catch {
      return null;
    }
  }

  private permissionDenied() {
    try {
      return Notification.permission === 'denied';
    } catch {
      return false;
    }
  }
}
