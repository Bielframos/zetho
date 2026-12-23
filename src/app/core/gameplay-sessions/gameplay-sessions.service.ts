import { computed, inject, Injectable, signal } from '@angular/core';
import { createSsrTaskRunner } from '../../utils/ssr-task';
import { AuthStore } from '../auth/auth.store';
import { InAppNotificationStore } from '../system/notifications/in-app-notification.store';
import { NotificationStore } from '../system/notifications/notification.store';
import { GameplaySessionsRepository } from './gameplay-sessions.repository';
import {
  CreateSessionDto,
  GameplaySession,
  ParticipantAction,
  SessionFilter,
  SessionListType,
  SessionTimeframe,
  UpdateSessionDto,
} from './gameplay-sessions.types';

/** Recorte da API para cada aba de `/sessions`. */
const LIST_TYPE_BY_FILTER: Record<SessionFilter, SessionListType> = {
  all: 'all',
  public: 'public',
  private: 'private',
  my_sessions: 'hosted',
  joined: 'joined',
  invites: 'invites',
};
const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

@Injectable({ providedIn: 'root' })
export class GameplaySessionsService {
  private repository = inject(GameplaySessionsRepository);
  private authStore = inject(AuthStore);
  private toastStore = inject(NotificationStore);
  private inAppStore = inject(InAppNotificationStore);
  private runAsSsrTask = createSsrTaskRunner();

  sessions = signal<GameplaySession[]>([]);
  loading = signal(false);
  detailLoading = signal(false);
  creating = signal(false);
  private activeActions = signal(new Set<string>());
  filter = signal<SessionFilter>('all');
  /** Próximas (agendadas e em andamento) ou passadas (concluídas e canceladas). */
  timeframe = signal<SessionTimeframe>('upcoming');
  hasMore = signal(false);
  loadingMore = signal(false);
  private loadedPages = 0;
  /** Invalida respostas de uma aba/recorte anterior (inclusive A → B → A). */
  private listGeneration = 0;
  searchQuery = signal('');
  selectedSession = signal<GameplaySession | null>(null);
  publicSession = signal<GameplaySession | null>(null);

  readonly currentProfile = computed(() => this.authStore.profile());
  readonly currentProfileId = computed(() => this.currentProfile()?.$id ?? '');
  private searchTimer?: ReturnType<typeof setTimeout>;

  setSearchQuery(value: string): void {
    const previous = this.searchQuery().trim();
    this.searchQuery.set(value);
    if (previous === value.trim()) return;

    ++this.listGeneration;
    clearTimeout(this.searchTimer);
    this.loading.set(true);
    this.loadingMore.set(false);
    this.hasMore.set(false);
    this.searchTimer = setTimeout(() => void this.loadSessions(), SEARCH_DEBOUNCE_MS);
  }

  isActionLoading(key: string): boolean {
    return this.activeActions().has(key);
  }

  /** Recarrega a primeira página da aba e do recorte atuais. */
  async loadSessions(): Promise<void> {
    clearTimeout(this.searchTimer);
    const generation = ++this.listGeneration;
    this.loading.set(true);
    this.loadingMore.set(false);
    try {
      const page = await this.repository.getSessionsPage({
        type: LIST_TYPE_BY_FILTER[this.filter()],
        when: this.effectiveTimeframe(),
        page: 1,
        limit: PAGE_SIZE,
        ...(this.searchQuery().trim() ? { search: this.searchQuery().trim() } : {}),
      });
      if (generation !== this.listGeneration) return;
      this.loadedPages = 1;
      this.sessions.set(page.rows);
      this.hasMore.set(page.hasMore);
    } catch (error) {
      if (generation !== this.listGeneration) return;
      this.sessions.set([]);
      this.hasMore.set(false);
      this.showError(error, 'Erro ao carregar as Jogatinas.');
    } finally {
      if (generation === this.listGeneration) this.loading.set(false);
    }
  }

  /** Acrescenta a próxima página sem duplicar Jogatinas já carregadas. */
  async loadMore(): Promise<void> {
    if (this.loading() || this.loadingMore() || !this.hasMore()) return;
    const generation = this.listGeneration;
    this.loadingMore.set(true);
    try {
      const page = await this.repository.getSessionsPage({
        type: LIST_TYPE_BY_FILTER[this.filter()],
        when: this.effectiveTimeframe(),
        page: this.loadedPages + 1,
        limit: PAGE_SIZE,
        ...(this.searchQuery().trim() ? { search: this.searchQuery().trim() } : {}),
      });
      if (generation !== this.listGeneration) return;
      this.loadedPages += 1;
      this.sessions.update((rows) => {
        const known = new Set(rows.map((row) => row.$id));
        return [...rows, ...page.rows.filter((row) => !known.has(row.$id))];
      });
      this.hasMore.set(page.hasMore);
    } catch (error) {
      if (generation !== this.listGeneration) return;
      this.showError(error, 'Erro ao carregar mais Jogatinas.');
    } finally {
      if (generation === this.listGeneration) this.loadingMore.set(false);
    }
  }

  /** Convites só fazem sentido para Jogatinas que ainda vão acontecer. */
  effectiveTimeframe(): SessionTimeframe {
    return this.filter() === 'invites' ? 'upcoming' : this.timeframe();
  }

  async loadSessionDetail(sessionId: string): Promise<GameplaySession | null> {
    this.detailLoading.set(true);
    try {
      const detail = await this.repository.getSessionById(sessionId);
      this.updateSessionInState(detail);
      this.selectedSession.set(detail);
      return detail;
    } catch (error) {
      this.selectedSession.set(null);
      this.showError(error, 'Não foi possível carregar a Jogatina.');
      return null;
    } finally {
      this.detailLoading.set(false);
    }
  }

  loadPublicSessionDetail(sessionId: string): Promise<GameplaySession | null> {
    return this.runAsSsrTask(() => this.loadPublicSessionDetailInternal(sessionId));
  }

  private async loadPublicSessionDetailInternal(
    sessionId: string,
  ): Promise<GameplaySession | null> {
    this.detailLoading.set(true);
    this.publicSession.set(null);
    try {
      const detail = await this.repository.getPublicSessionById(sessionId);
      this.publicSession.set(detail);
      return detail;
    } catch (error) {
      this.publicSession.set(null);
      this.showError(error, 'Não foi possível carregar a Jogatina.');
      return null;
    } finally {
      this.detailLoading.set(false);
    }
  }

  async createSession(dto: CreateSessionDto): Promise<GameplaySession | null> {
    this.creating.set(true);
    try {
      const { session: created, created: result } =
        await this.repository.createSession(dto);
      // Nova Jogatina é sempre futura: só entra na lista de próximas.
      this.updateSessionInState(
        created,
        this.effectiveTimeframe() === 'upcoming' && this.matchesNewSession(created),
      );
      const invited = result.invitedCount ?? 0;
      this.toastStore.show({
        message: result.invitationsFailed
          ? 'Jogatina criada, mas alguns convites não foram enviados. Tente de novo pelos detalhes.'
          : invited > 0
            ? `Jogatina criada e ${invited === 1 ? '1 convite enviado' : `${invited} convites enviados`}!`
            : 'Jogatina criada com sucesso!',
        type: result.invitationsFailed ? 'error' : 'success',
      });
      this.inAppStore.addNotification({
        title: 'Jogatina criada',
        message: `Sua Jogatina "${created.title}" para ${created.gameName} está no ar!`,
        type: 'system',
        sessionId: created.$id,
      });
      return created;
    } catch (error) {
      this.showError(error, 'Erro ao criar a Jogatina.');
      return null;
    } finally {
      this.creating.set(false);
    }
  }

  /** Envia só os campos alterados; o anfitrião é validado pela API. */
  async updateSession(
    sessionId: string,
    dto: UpdateSessionDto,
  ): Promise<boolean> {
    const key = `update:${sessionId}`;
    if (this.isActionLoading(key)) return false;
    this.setActionLoading(key, true);
    try {
      const updated = await this.repository.updateSession(sessionId, dto);
      this.updateSessionInState(updated);
      void this.loadSessions();
      this.toastStore.show({
        message: dto.scheduledAt
          ? 'Jogatina atualizada. Os participantes foram avisados do novo horário.'
          : 'Jogatina atualizada.',
        type: 'success',
      });
      return true;
    } catch (error) {
      this.showError(error, 'Não foi possível salvar as alterações.');
      return false;
    } finally {
      this.setActionLoading(key, false);
    }
  }

  async requestToJoin(sessionId: string): Promise<void> {
    await this.runMutation(
      `join:${sessionId}`,
      () => this.repository.requestToJoin(sessionId),
      sessionId,
      'Solicitação enviada ao host.',
    );
  }

  async respondToInvitation(
    sessionId: string,
    action: 'accept' | 'decline',
  ): Promise<void> {
    await this.runMutation(
      `invitation:${action}:${sessionId}`,
      () => this.repository.respondToInvitation(sessionId, action),
      sessionId,
      action === 'accept' ? 'Convite aceito!' : 'Convite recusado.',
    );
  }

  async leaveSession(sessionId: string): Promise<void> {
    await this.runMutation(
      `leave:${sessionId}`,
      () => this.repository.leaveSession(sessionId),
      sessionId,
      'Você saiu da Jogatina.',
    );
  }

  async updateParticipant(
    sessionId: string,
    participantId: string,
    action: ParticipantAction,
  ): Promise<void> {
    const messages: Record<ParticipantAction, string> = {
      approve: 'Entrada aprovada.',
      reject: 'Solicitação recusada.',
      remove: 'Participante removido.',
      cancel_invite: 'Convite cancelado.',
    };
    await this.runMutation(
      `${action}:${participantId}`,
      () => this.repository.updateParticipant(sessionId, participantId, action),
      sessionId,
      messages[action],
    );
  }

  async inviteParticipants(
    sessionId: string,
    profileIds: string[],
  ): Promise<boolean> {
    const key = `invite:${sessionId}`;
    if (this.isActionLoading(key)) return false;
    this.setActionLoading(key, true);
    try {
      const response = await this.repository.inviteParticipants(
        sessionId,
        profileIds,
      );
      await this.refreshAfterMutation(sessionId);
      this.toastStore.show({
        message:
          response.invited.length === 1
            ? 'Convite enviado!'
            : `${response.invited.length} convites enviados!`,
        type: 'success',
      });
      return true;
    } catch (error) {
      this.showError(error, 'Erro ao enviar convites.');
      return false;
    } finally {
      this.setActionLoading(key, false);
    }
  }

  async cancelSession(sessionId: string): Promise<void> {
    const succeeded = await this.runMutation(
      `cancel:${sessionId}`,
      () => this.repository.cancelSession(sessionId),
      sessionId,
      'Jogatina cancelada.',
    );
    if (succeeded) {
      this.sessions.update((rows) =>
        rows.filter((row) => row.$id !== sessionId),
      );
    }
  }

  private async runMutation(
    key: string,
    mutation: () => Promise<void>,
    sessionId: string | null,
    successMessage: string,
  ): Promise<boolean> {
    if (this.isActionLoading(key)) return false;
    this.setActionLoading(key, true);
    try {
      await mutation();
      if (sessionId) await this.refreshAfterMutation(sessionId);
      else {
        await Promise.all([
          this.loadSessions(),
          this.inAppStore.loadNotifications(),
        ]);
      }
      this.toastStore.show({ message: successMessage, type: 'success' });
      return true;
    } catch (error) {
      this.showError(error, 'Não foi possível concluir a ação.');
      return false;
    } finally {
      this.setActionLoading(key, false);
    }
  }

  private async refreshAfterMutation(sessionId: string): Promise<void> {
    await Promise.all([
      this.loadSessionDetail(sessionId),
      this.loadSessions(),
      this.inAppStore.loadNotifications(),
    ]);
  }

  private setActionLoading(key: string, active: boolean) {
    this.activeActions.update((current) => {
      const next = new Set(current);
      active ? next.add(key) : next.delete(key);
      return next;
    });
  }

  private matchesNewSession(session: GameplaySession): boolean {
    const filter = this.filter();
    if (filter === 'joined' || filter === 'invites') return false;
    if (filter === 'public' && session.privacy !== 'public') return false;
    if (filter === 'private' && session.privacy !== 'closed') return false;
    const search = this.searchQuery().trim().toLowerCase();
    return (
      session.title.toLowerCase().includes(search) ||
      session.gameName.toLowerCase().includes(search)
    );
  }

  private updateSessionInState(
    updated: GameplaySession,
    prepend = false,
  ): void {
    this.sessions.update((rows) => {
      const exists = rows.some((row) => row.$id === updated.$id);
      if (!exists) return prepend ? [updated, ...rows] : rows;
      return rows.map((row) => (row.$id === updated.$id ? updated : row));
    });
    if (this.selectedSession()?.$id === updated.$id) {
      this.selectedSession.set(updated);
    }
  }

  private showError(error: unknown, fallback: string) {
    this.toastStore.show({
      message: error instanceof Error ? error.message : fallback,
      type: 'error',
    });
  }
}
