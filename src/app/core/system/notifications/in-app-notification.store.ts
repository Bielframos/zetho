import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  NgZone,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { GameplaySessionsRepository } from '../../gameplay-sessions/gameplay-sessions.repository';
import {
  BADGE_UNLOCKED,
  BadgeCelebration,
} from '../../achievements/badge-celebration';
import {
  isLinkedNotificationType,
  LinkedNotificationType,
} from './notification-kinds';

export interface InAppNotification {
  $id?: string;
  id?: string;
  title: string;
  body?: string;
  message?: string;
  type:
    | 'session_invite'
    | 'session_rsvp'
    | 'session_reminder'
    | 'session_update'
    | 'entry_comment'
    | 'game_comment'
    | 'badge_unlocked'
    | LinkedNotificationType
    | 'system';
  read: boolean;
  createdAt: string;
  /** Pessoas agrupadas no aviso ("Fulano e mais 3 curtiram"). */
  actorCount?: number;
  avatarUrl?: string;
  senderGamertag?: string;
  entityId?: string;
  sessionId?: string;
  participantId?: string;
  actionStatus?: string;
  targetUrl?: string;
  status?: 'pending' | 'accepted' | 'declined' | 'cancelled';
}

/** Atualização periódica com a aba visível. */
export const NOTIFICATIONS_REFRESH_MS = 2 * 60 * 1000;
/** Ao voltar para a aba, só busca de novo se a última leitura for mais antiga. */
export const NOTIFICATIONS_FOCUS_GAP_MS = 30 * 1000;

@Injectable({ providedIn: 'root' })
export class InAppNotificationStore {
  private repository = inject(GameplaySessionsRepository);
  private celebration = inject(BadgeCelebration);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopAutoRefresh());
  }

  private notificationsSignal = signal<InAppNotification[]>([]);

  /**
   * Sessão atual da lista. Muda ao sair ou trocar de conta (inclusive
   * A → B → A), para descartar respostas que chegarem depois.
   */
  private generation = 0;
  private requestSeq = 0;
  /** Início da última leitura (com ou sem sucesso). */
  private lastLoadedAt = 0;
  private refreshSession = '';
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private detachRefreshListeners: (() => void) | null = null;
  /** Lidas/excluídas aqui enquanto uma leitura estava em andamento. */
  private locallyRead = new Set<string>();
  private locallyDeleted = new Set<string>();

  readonly notifications = computed(() => this.notificationsSignal());
  /**
   * Contador de não lidas (sinal público e estável, usado pelo sino e pela
   * barra inferior). Com `startAutoRefresh`, atualiza sozinho.
   */
  readonly unreadCount = computed(
    () => this.notificationsSignal().filter((n) => !n.read).length,
  );

  /**
   * Liga a atualização automática para a sessão `sessionKey` (perfil logado):
   * carrega agora, repete a cada {@link NOTIFICATIONS_REFRESH_MS} só com a aba
   * visível e atualiza ao voltar para a aba. Trocar de sessão limpa a lista.
   * No servidor só carrega uma vez.
   */
  startAutoRefresh(sessionKey: string): void {
    if (sessionKey !== this.refreshSession) {
      this.resetSession();
      this.refreshSession = sessionKey;
    }
    void this.loadNotifications();
    if (!this.isBrowser) return;
    this.attachRefreshListeners();
    this.scheduleRefresh();
  }

  stopAutoRefresh(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    this.detachRefreshListeners?.();
    this.detachRefreshListeners = null;
  }

  async loadNotifications(): Promise<void> {
    const generation = this.generation;
    const seq = ++this.requestSeq;
    this.lastLoadedAt = Date.now();
    try {
      const items = await this.repository.getNotifications();
      // Resposta de uma sessão anterior ou superada por uma leitura mais nova.
      if (generation !== this.generation || seq !== this.requestSeq) return;
      if (Array.isArray(items)) {
        const mapped: InAppNotification[] = items
          .filter((n) => !this.locallyDeleted.has(n.$id))
          .map((n) => ({
          id: n.$id,
          title: n.title,
          message: n.body || '',
          type: n.type || 'system',
          read: (n.read ?? false) || this.locallyRead.has(n.$id),
          createdAt: n.$createdAt
            ? this.formatRelativeTime(n.$createdAt)
            : 'Agora',
          sessionId:
            n.type === 'entry_comment' ||
            n.type === 'game_comment' ||
            n.type === BADGE_UNLOCKED ||
            isLinkedNotificationType(n.type)
              ? undefined
              : n.entityId,
          entityId: n.entityId,
          participantId: n.participantId,
          actionStatus: n.actionStatus,
          targetUrl: n.targetUrl,
          actorCount: n.actorCount ?? undefined,
          // Aviso do sistema: o "remetente" é a própria pessoa, não é exibido.
          avatarUrl:
            n.type === BADGE_UNLOCKED || n.type === 'game_release'
              ? undefined
              : n.senderProfile?.avatarUrl,
          senderGamertag:
            n.type === BADGE_UNLOCKED || n.type === 'game_release'
              ? undefined
              : n.senderProfile?.gamertag,
          status:
            n.type !== 'session_invite'
              ? undefined
              : n.actionStatus === 'invited'
                ? 'pending'
                : n.actionStatus === 'confirmed'
                  ? 'accepted'
                  : n.actionStatus === 'declined'
                    ? 'declined'
                    : n.actionStatus === 'cancelled'
                      ? 'cancelled'
                      : undefined,
        }));
        this.notificationsSignal.set(mapped);
        this.celebration.announce(mapped);
      }
    } catch {}
  }

  async markAsRead(id: string): Promise<void> {
    const previous = this.notificationsSignal();
    const updated = this.notificationsSignal().map((n) =>
      n.id === id || n.$id === id ? { ...n, read: true } : n,
    );
    this.notificationsSignal.set(updated);
    this.locallyRead.add(id);
    try {
      await this.repository.markNotificationAsRead(id);
    } catch (error) {
      this.locallyRead.delete(id);
      this.notificationsSignal.set(previous);
      throw error;
    }
  }

  async markAllAsRead(): Promise<void> {
    const list = this.notificationsSignal();
    const updated = list.map((n) => ({ ...n, read: true }));
    this.notificationsSignal.set(updated);
    const marked = list
      .filter((notification) => !notification.read)
      .map((notification) => notification.id || notification.$id || '');
    marked.forEach((id) => this.locallyRead.add(id));

    try {
      await Promise.all(
        list
          .filter((notification) => !notification.read)
          .map((notification) =>
            this.repository.markNotificationAsRead(
              notification.id || notification.$id || '',
            ),
          ),
      );
    } catch (error) {
      marked.forEach((id) => this.locallyRead.delete(id));
      this.notificationsSignal.set(list);
      throw error;
    }
  }

  async deleteNotification(id: string): Promise<void> {
    const previous = this.notificationsSignal();
    this.notificationsSignal.set(
      previous.filter(
        (notification) => notification.id !== id && notification.$id !== id,
      ),
    );
    this.locallyDeleted.add(id);
    try {
      await this.repository.deleteNotification(id);
    } catch (error) {
      this.locallyDeleted.delete(id);
      this.notificationsSignal.set(previous);
      throw error;
    }
  }

  /** Esvazia a lista e encerra a sessão: respostas pendentes são descartadas. */
  clear(): void {
    this.stopAutoRefresh();
    this.resetSession();
    this.refreshSession = '';
  }

  private resetSession() {
    this.generation += 1;
    this.lastLoadedAt = 0;
    this.locallyRead.clear();
    this.locallyDeleted.clear();
    this.notificationsSignal.set([]);
  }

  private isPageVisible() {
    return this.document.visibilityState !== 'hidden';
  }

  /** Próxima leitura agendada; nenhuma com a aba oculta. */
  private scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    if (!this.detachRefreshListeners || !this.isPageVisible()) return;
    // Fora da zona: um timer permanente impediria o app de ficar estável
    // (o service worker registra quando o app estabiliza). Sinais atualizam
    // a tela mesmo assim.
    this.zone.runOutsideAngular(() => {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = undefined;
        if (!this.isPageVisible()) return;
        void this.loadNotifications().finally(() => this.scheduleRefresh());
      }, NOTIFICATIONS_REFRESH_MS);
    });
  }

  private attachRefreshListeners() {
    if (this.detachRefreshListeners) return;
    const window = this.document.defaultView;
    const onVisible = () => {
      if (!this.isPageVisible()) {
        clearTimeout(this.refreshTimer);
        this.refreshTimer = undefined;
        return;
      }
      if (Date.now() - this.lastLoadedAt >= NOTIFICATIONS_FOCUS_GAP_MS)
        void this.loadNotifications();
      this.scheduleRefresh();
    };
    this.zone.runOutsideAngular(() => {
      this.document.addEventListener('visibilitychange', onVisible);
      window?.addEventListener('focus', onVisible);
    });
    this.detachRefreshListeners = () => {
      this.document.removeEventListener('visibilitychange', onVisible);
      window?.removeEventListener('focus', onVisible);
    };
  }

  dismissLocalNotification(id: string): void {
    const updated = this.notificationsSignal().filter(
      (n) => n.id !== id && n.$id !== id,
    );
    this.notificationsSignal.set(updated);
  }

  addNotification(
    item: Omit<InAppNotification, 'id' | 'createdAt' | 'read'>,
  ): void {
    const newNotif: InAppNotification = {
      ...item,
      id: `notif-${Date.now()}`,
      read: false,
      createdAt: 'Agora mesmo',
    };
    this.notificationsSignal.update((arr) => [newNotif, ...arr]);
  }

  async acceptSessionInvite(notificationId: string): Promise<void> {
    const notif = this.notificationsSignal().find(
      (n) => n.id === notificationId || n.$id === notificationId,
    );
    if (!notif?.sessionId) {
      throw new Error('Jogatina do convite não encontrada.');
    }

    await this.repository.respondToInvitation(notif.sessionId, 'accept');
    this.notificationsSignal.update((items) =>
      items.map((item) =>
        item.id === notificationId || item.$id === notificationId
          ? { ...item, read: true, status: 'accepted' }
          : item,
      ),
    );
    await this.repository.markNotificationAsRead(notificationId);
  }

  async declineSessionInvite(notificationId: string): Promise<void> {
    const notif = this.notificationsSignal().find(
      (n) => n.id === notificationId || n.$id === notificationId,
    );
    if (!notif?.sessionId) {
      throw new Error('Jogatina do convite não encontrada.');
    }

    await this.repository.respondToInvitation(notif.sessionId, 'decline');
    this.notificationsSignal.update((items) =>
      items.map((item) =>
        item.id === notificationId || item.$id === notificationId
          ? { ...item, read: true, status: 'declined' }
          : item,
      ),
    );
    await this.repository.markNotificationAsRead(notificationId);
  }

  private formatRelativeTime(isoString: string): string {
    try {
      const date = new Date(isoString);
      const diffMs = Date.now() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Agora mesmo';
      if (diffMins < 60) return `Há ${diffMins} min`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `Há ${diffHours}h`;
      return date.toLocaleDateString('pt-BR');
    } catch {
      return isoString;
    }
  }
}
