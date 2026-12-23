import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthStore } from '../auth/auth.store';
import {
  CreateSessionDto,
  CreatedSessionResult,
  GameplaySession,
  ParticipantAction,
  SessionListPage,
  SessionListType,
  SessionParticipant,
  SessionTimeframe,
  UpdateSessionDto,
} from './gameplay-sessions.types';
import type { LinkedNotificationType } from '../system/notifications/notification-kinds';

export interface GameplayNotificationDto {
  $id: string;
  title: string;
  body: string;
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
  $createdAt: string;
  actorCount?: number | null;
  entityId?: string;
  participantId?: string;
  actionStatus?: string;
  targetUrl?: string;
  senderProfile?: { avatarUrl?: string; gamertag?: string } | null;
}

@Injectable({ providedIn: 'root' })
export class GameplaySessionsRepository {
  private authStore = inject(AuthStore);

  private async fetchApi<T>(
    path: string,
    init: RequestInit = {},
    opts: { auth?: boolean } = { auth: true },
  ): Promise<T> {
    const headers = new Headers(init.headers ?? {});
    headers.set('Content-Type', 'application/json');
    if (opts.auth !== false) {
      const jwt = await this.authStore.getJwt();
      if (jwt) headers.set('Authorization', `Bearer ${jwt}`);
    }

    const response = await fetch(
      new URL(path, environment.zethoApiEndpoint).toString(),
      { ...init, headers },
    );
    if (!response.ok) {
      let message = 'Ocorreu um erro ao processar a requisição.';
      try {
        const payload = await response.json();
        message = payload?.message ?? message;
      } catch {}
      throw new Error(message);
    }
    return (await response.json()) as T;
  }

  async getSessions(
    type: 'public' | 'my_sessions' | 'invites' = 'public',
  ): Promise<GameplaySession[]> {
    const response = await this.fetchApi<{
      rows: GameplaySession[];
      total: number;
    }>(`api/gameplay-sessions?type=${type}`);
    return response.rows ?? [];
  }

  /** Página de `/sessions`; `hasMore` é estimado se a API ainda não o enviar. */
  async getSessionsPage(params: {
    type: SessionListType;
    when: SessionTimeframe;
    page: number;
    limit: number;
    gameId?: string;
    search?: string;
  }): Promise<SessionListPage> {
    const query = new URLSearchParams({
      type: params.type,
      when: params.when,
      page: String(params.page),
      limit: String(params.limit),
    });
    if (params.gameId) query.set('gameId', params.gameId);
    if (params.search) query.set('search', params.search);
    const response = await this.fetchApi<{
      rows?: GameplaySession[];
      total?: number;
      hasMore?: boolean;
      appliedSearch?: string;
    }>(`api/gameplay-sessions?${query.toString()}`);
    const rows = response.rows ?? [];
    // Versões anteriores da API ignoram o parâmetro de busca.
    const legacySearch =
      params.search && response.appliedSearch !== params.search
        ? params.search.toLowerCase()
        : '';
    return {
      rows: legacySearch
        ? rows.filter(
            (row) =>
              row.title.toLowerCase().includes(legacySearch) ||
              row.gameName.toLowerCase().includes(legacySearch),
          )
        : rows,
      total: response.total ?? rows.length,
      hasMore: response.hasMore ?? rows.length >= params.limit,
    };
  }

  /** Próximas Jogatinas públicas de um jogo; também funciona sem login. */
  async getPublicUpcomingSessions(params: {
    gameId: string;
    page?: number;
    limit?: number;
  }): Promise<SessionListPage> {
    const query = new URLSearchParams({
      gameId: params.gameId,
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 5),
    });
    const response = await this.fetchApi<{
      rows?: GameplaySession[];
      total?: number;
      hasMore?: boolean;
    }>(
      `api/gameplay-sessions/public?${query.toString()}`,
      {},
      { auth: this.authStore.isAuthenticated() },
    );
    const rows = response.rows ?? [];
    return {
      rows,
      total: response.total ?? rows.length,
      hasMore: response.hasMore ?? false,
    };
  }

  async getSessionById(id: string): Promise<GameplaySession> {
    return await this.fetchApi<GameplaySession>(`api/gameplay-sessions/${id}`);
  }

  async getPublicSessionById(id: string): Promise<GameplaySession> {
    return await this.fetchApi<GameplaySession>(
      `api/gameplay-sessions/public/${encodeURIComponent(id)}`,
      {},
      { auth: this.authStore.isAuthenticated() },
    );
  }

  async createSession(
    dto: CreateSessionDto,
  ): Promise<{ session: GameplaySession; created: CreatedSessionResult }> {
    const created = await this.fetchApi<CreatedSessionResult>(
      'api/gameplay-sessions',
      { method: 'POST', body: JSON.stringify(dto) },
    );
    return { session: await this.getSessionById(created.$id), created };
  }

  async updateSession(
    sessionId: string,
    dto: UpdateSessionDto,
  ): Promise<GameplaySession> {
    await this.fetchApi(
      `api/gameplay-sessions/${encodeURIComponent(sessionId)}`,
      { method: 'PATCH', body: JSON.stringify(dto) },
    );
    return await this.getSessionById(sessionId);
  }

  async requestToJoin(sessionId: string): Promise<void> {
    await this.fetchApi(`api/gameplay-sessions/${sessionId}/join-requests`, {
      method: 'POST',
    });
  }

  async respondToInvitation(
    sessionId: string,
    action: 'accept' | 'decline',
  ): Promise<void> {
    await this.fetchApi(
      `api/gameplay-sessions/${sessionId}/invitations/respond`,
      { method: 'POST', body: JSON.stringify({ action }) },
    );
  }

  async leaveSession(sessionId: string): Promise<void> {
    await this.fetchApi(`api/gameplay-sessions/${sessionId}/leave`, {
      method: 'POST',
    });
  }

  async updateParticipant(
    sessionId: string,
    participantId: string,
    action: ParticipantAction,
  ): Promise<void> {
    await this.fetchApi(
      `api/gameplay-sessions/${sessionId}/participants/${participantId}`,
      { method: 'PATCH', body: JSON.stringify({ action }) },
    );
  }

  async inviteParticipants(
    sessionId: string,
    profileIds: string[],
  ): Promise<{ invited: SessionParticipant[] }> {
    return await this.fetchApi<{ invited: SessionParticipant[] }>(
      `api/gameplay-sessions/${sessionId}/invite`,
      {
        method: 'POST',
        body: JSON.stringify({ invitedProfileIds: profileIds }),
      },
    );
  }

  async cancelSession(sessionId: string): Promise<void> {
    await this.fetchApi(`api/gameplay-sessions/${sessionId}/cancel`, {
      method: 'DELETE',
    });
  }

  async getNotifications(): Promise<GameplayNotificationDto[]> {
    const response = await this.fetchApi<{
      rows: GameplayNotificationDto[];
      total: number;
    }>('api/notifications');
    return response.rows ?? [];
  }

  async markNotificationAsRead(id: string): Promise<void> {
    await this.fetchApi(`api/notifications/${id}/read`, { method: 'PATCH' });
  }

  async deleteNotification(id: string): Promise<void> {
    await this.fetchApi(`api/notifications/${id}`, { method: 'DELETE' });
  }
}
