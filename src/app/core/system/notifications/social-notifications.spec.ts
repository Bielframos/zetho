import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { GameplaySessionsRepository } from '../../gameplay-sessions/gameplay-sessions.repository';
import { InAppNotificationStore } from './in-app-notification.store';
import { NotificationsSheetComponent } from './notifications-sheet.component';
import {
  isSafeInternalUrl,
  linkedNotificationCopy,
} from './notification-kinds';

const row = (overrides: Record<string, unknown>) => ({
  $id: 'n1',
  title: 'bia curtiu seu registro',
  body: 'Hollow Knight',
  type: 'entry_like',
  read: false,
  $createdAt: new Date().toISOString(),
  entityId: 'entry-1',
  targetUrl: '/jogo/hollow-knight',
  senderProfile: { gamertag: 'bia', avatarUrl: undefined },
  ...overrides,
});

describe('social notifications in the panel', () => {
  function setup(rows: unknown[]) {
    const repository = {
      getNotifications: jasmine.createSpy().and.resolveTo(rows),
      markNotificationAsRead: jasmine.createSpy().and.resolveTo(),
      deleteNotification: jasmine.createSpy().and.resolveTo(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: GameplaySessionsRepository, useValue: repository },
      ],
    });
    return { repository, store: TestBed.inject(InAppNotificationStore) };
  }

  it('maps social types with their destination and never as a Jogatina', async () => {
    const { store } = setup([
      row({}),
      row({
        $id: 'n2',
        type: 'new_follower',
        title: 'duda e mais 2 pessoas começaram a seguir você',
        entityId: 'profile-ana',
        targetUrl: '/player/ana/conexoes',
        actorCount: 3,
      }),
    ]);
    await store.loadNotifications();

    const [like, follow] = store.notifications();
    expect(like.sessionId).toBeUndefined();
    expect(like.targetUrl).toBe('/jogo/hollow-knight');
    expect(like.senderGamertag).toBe('bia');
    expect(follow.sessionId).toBeUndefined();
    expect(follow.actorCount).toBe(3);
    expect(store.unreadCount()).toBe(2);
  });

  it('opens the destination from the panel and marks it as read', async () => {
    const { store, repository } = setup([row({})]);
    await store.loadNotifications();
    const fixture = TestBed.createComponent(NotificationsSheetComponent);
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const sheet = fixture.componentInstance;

    const [notif] = store.notifications();
    expect(sheet.targetLink(notif)?.label).toBe('Ver jogo');
    sheet.onOpenTarget(notif);

    expect(repository.markNotificationAsRead).toHaveBeenCalledWith('n1');
    expect(navigate).toHaveBeenCalledWith('/jogo/hollow-knight');
  });

  it('refuses destinations outside the app', async () => {
    const { store } = setup([
      row({ targetUrl: '//evil.example/x' }),
      row({ $id: 'n2', targetUrl: 'https://evil.example' }),
    ]);
    await store.loadNotifications();
    const sheet = TestBed.createComponent(NotificationsSheetComponent)
      .componentInstance;
    for (const notif of store.notifications())
      expect(sheet.targetLink(notif)).toBeNull();
  });

  it('labels grouped followers by the connections page', () => {
    expect(linkedNotificationCopy('new_follower', 1)?.label).toBe('Ver perfil');
    expect(linkedNotificationCopy('new_follower', 4)?.label).toBe(
      'Ver conexões',
    );
    expect(linkedNotificationCopy('review_vote')?.label).toBe('Ver reviews');
    expect(linkedNotificationCopy('session_invite')).toBeNull();
    expect(isSafeInternalUrl('/player/ana')).toBeTrue();
    expect(isSafeInternalUrl('javascript:alert(1)')).toBeFalse();
  });
});

describe('game release notifications in the panel', () => {
  it('shows a release as a system notice that opens the game', async () => {
    const repository = {
      getNotifications: jasmine.createSpy().and.resolveTo([
        row({
          type: 'game_release',
          title: 'Silksong foi lançado',
          body: 'Estava na sua lista de desejos. Já dá para jogar!',
          entityId: 'game-1',
          targetUrl: '/jogo/silksong',
          senderProfile: { gamertag: 'ana', avatarUrl: 'https://x/a.png' },
        }),
      ]),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: GameplaySessionsRepository, useValue: repository },
      ],
    });
    const store = TestBed.inject(InAppNotificationStore);
    await store.loadNotifications();

    const [release] = store.notifications();
    expect(release.sessionId).toBeUndefined();
    expect(release.senderGamertag).toBeUndefined();
    expect(release.avatarUrl).toBeUndefined();
    const sheet = TestBed.createComponent(NotificationsSheetComponent)
      .componentInstance;
    expect(sheet.targetLink(release)?.label).toBe('Ver jogo');
  });
});
