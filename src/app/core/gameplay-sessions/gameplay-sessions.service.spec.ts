import { signal } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { InAppNotificationStore } from '../system/notifications/in-app-notification.store';
import { NotificationStore } from '../system/notifications/notification.store';
import { GameplaySessionsRepository } from './gameplay-sessions.repository';
import { GameplaySessionsService } from './gameplay-sessions.service';
import { GameplaySession, SessionListPage } from './gameplay-sessions.types';

describe('GameplaySessionsService — lista paginada', () => {
  let getSessionsPage: jasmine.Spy;
  let service: GameplaySessionsService;

  const session = (id: string): GameplaySession => ({
    $id: id,
    hostProfileId: 'host',
    gameId: 'game',
    gameName: 'Game',
    title: `Jogatina ${id}`,
    scheduledAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    privacy: 'public',
    maxPlayers: 4,
    confirmedCount: 1,
    status: 'scheduled',
    $createdAt: new Date().toISOString(),
  });
  const page = (ids: string[], hasMore: boolean): SessionListPage => ({
    rows: ids.map(session),
    total: ids.length,
    hasMore,
  });

  beforeEach(() => {
    getSessionsPage = jasmine.createSpy('getSessionsPage');
    TestBed.configureTestingModule({
      providers: [
        { provide: GameplaySessionsRepository, useValue: { getSessionsPage } },
        { provide: AuthStore, useValue: { profile: signal(null) } },
        { provide: NotificationStore, useValue: { show: jasmine.createSpy() } },
        {
          provide: InAppNotificationStore,
          useValue: { loadNotifications: jasmine.createSpy() },
        },
      ],
    });
    service = TestBed.inject(GameplaySessionsService);
  });

  it('pede à API o recorte da aba e do período, uma página por vez', async () => {
    getSessionsPage.and.returnValues(
      Promise.resolve(page(['a', 'b'], true)),
      Promise.resolve(page(['b', 'c'], false)),
    );
    service.filter.set('my_sessions');
    service.timeframe.set('past');

    await service.loadSessions();
    await service.loadMore();

    expect(getSessionsPage.calls.argsFor(0)[0]).toEqual({
      type: 'hosted',
      when: 'past',
      page: 1,
      limit: 20,
    });
    expect(getSessionsPage.calls.argsFor(1)[0]).toEqual(
      jasmine.objectContaining({ page: 2 }),
    );
    expect(service.sessions().map((row) => row.$id)).toEqual(['a', 'b', 'c']);
    expect(service.hasMore()).toBeFalse();
    await service.loadMore();
    expect(getSessionsPage).toHaveBeenCalledTimes(2);
  });

  it('convites sempre olham as próximas', async () => {
    getSessionsPage.and.resolveTo(page([], false));
    service.filter.set('invites');
    service.timeframe.set('past');
    await service.loadSessions();
    expect(getSessionsPage.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ type: 'invites', when: 'upcoming' }),
    );
  });

  it('aguarda a digitação, invalida a página pendente e conserva a busca ao paginar', fakeAsync(() => {
    let resolveOlderPage!: (value: SessionListPage) => void;
    getSessionsPage.and.returnValues(
      Promise.resolve(page(['inicial'], true)),
      new Promise<SessionListPage>((resolve) => (resolveOlderPage = resolve)),
      Promise.resolve(page(['resultado'], true)),
      Promise.resolve(page(['outro-resultado'], false)),
    );

    void service.loadSessions();
    flushMicrotasks();
    void service.loadMore();
    service.setSearchQuery('ran');
    tick(200);
    service.setSearchQuery('ranked');
    resolveOlderPage(page(['atrasada'], false));
    flushMicrotasks();
    expect(service.sessions().map((row) => row.$id)).toEqual(['inicial']);
    expect(service.loading()).toBeTrue();
    tick(299);
    expect(getSessionsPage).toHaveBeenCalledTimes(2);
    tick(1);
    expect(getSessionsPage.calls.argsFor(2)[0]).toEqual(
      jasmine.objectContaining({ search: 'ranked', page: 1 }),
    );
    void service.loadMore();
    flushMicrotasks();
    expect(getSessionsPage.calls.argsFor(3)[0]).toEqual(
      jasmine.objectContaining({ search: 'ranked', page: 2 }),
    );
    expect(service.sessions().map((row) => row.$id)).toEqual([
      'resultado', 'outro-resultado',
    ]);
    expect(service.loading()).toBeFalse();
  }));

  it('ignora a resposta atrasada de uma aba anterior (A → B → A)', async () => {
    let resolveFirst!: (value: SessionListPage) => void;
    getSessionsPage.and.returnValues(
      new Promise<SessionListPage>((resolve) => (resolveFirst = resolve)),
      Promise.resolve(page(['b'], false)),
      Promise.resolve(page(['a2'], false)),
    );

    service.filter.set('all');
    const first = service.loadSessions();
    service.filter.set('joined');
    await service.loadSessions();
    service.filter.set('all');
    await service.loadSessions();
    resolveFirst(page(['a-antigo'], true));
    await first;

    expect(service.sessions().map((row) => row.$id)).toEqual(['a2']);
    expect(service.hasMore()).toBeFalse();
    expect(service.loading()).toBeFalse();
  });
});
