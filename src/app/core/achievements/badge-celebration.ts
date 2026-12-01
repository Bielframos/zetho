import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, Injector, PLATFORM_ID } from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import { NotificationStore } from '../system/notifications/notification.store';
import type { InAppNotification } from '../system/notifications/in-app-notification.store';

const STORAGE_KEY = 'zetho:celebrated-badges';
const MAX_REMEMBERED = 50;

/** Tipo da notificação criada pela API ao desbloquear uma insígnia. */
export const BADGE_UNLOCKED = 'badge_unlocked';

export function achievementsLink(gamertag: string | null | undefined) {
  return ['/player', gamertag ?? '', 'conquistas'];
}

/**
 * Aviso de celebração: ao carregar as notificações, cada insígnia nova e não
 * lida vira um aviso com atalho para o catálogo, uma única vez por aparelho.
 */
@Injectable({ providedIn: 'root' })
export class BadgeCelebration {
  private readonly toast = inject(NotificationStore);
  // Resolvido só quando há insígnia nova: a loja de notificações não passa a
  // depender da sessão para os demais tipos.
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly shownThisSession = new Set<string>();

  announce(notifications: InAppNotification[]) {
    if (!this.isBrowser) return;
    const candidates = notifications.filter(
      (notification) =>
        notification.type === BADGE_UNLOCKED &&
        !notification.read &&
        !!(notification.id ?? notification.$id),
    );
    if (!candidates.length) return;

    const gamertag = this.injector.get(AuthStore).profile()?.gamertag;
    if (!gamertag) return;

    const remembered = this.read();
    const fresh = candidates.filter((notification) => {
      const id = (notification.id ?? notification.$id)!;
      return !remembered.includes(id) && !this.shownThisSession.has(id);
    });
    if (!fresh.length) return;

    for (const notification of fresh.slice(0, 3)) {
      const id = (notification.id ?? notification.$id)!;
      this.shownThisSession.add(id);
      this.toast.show({
        message: [notification.title, notification.message]
          .filter(Boolean)
          .join(' · '),
        type: 'success',
        iconUrl: '/z-coin.webp',
        timeout: 8000,
        action: {
          label: 'Ver conquistas',
          link: achievementsLink(gamertag),
          ...(notification.entityId
            ? { queryParams: { insignia: notification.entityId } }
            : {}),
        },
      });
    }

    this.write([
      ...remembered,
      ...fresh.map((notification) => (notification.id ?? notification.$id)!),
    ]);
  }

  private read(): string[] {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id) => typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  }

  private write(ids: string[]) {
    try {
      globalThis.localStorage?.setItem(
        STORAGE_KEY,
        JSON.stringify(ids.slice(-MAX_REMEMBERED)),
      );
    } catch {
      /* Sem armazenamento local: o aviso só não é lembrado entre sessões. */
    }
  }
}
