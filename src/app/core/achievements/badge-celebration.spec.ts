import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { GameplaySessionsRepository } from '../gameplay-sessions/gameplay-sessions.repository';
import { InAppNotificationStore } from '../system/notifications/in-app-notification.store';
import { NotificationStore } from '../system/notifications/notification.store';
import { BadgeCelebration } from './badge-celebration';

describe('BadgeCelebration', () => {
  let toast: { show: jasmine.Spy };
  let repository: { getNotifications: jasmine.Spy };

  const badgeRow = (id: string, read = false) => ({
    $id: id,
    title: 'Insígnia desbloqueada: Crítico Ativo',
    body: 'Você ganhou +25 Z-Coins. Veja suas conquistas.',
    type: 'badge_unlocked',
    read,
    $createdAt: new Date().toISOString(),
    entityId: 'reviews_5',
    senderProfile: { gamertag: 'ana', avatarUrl: 'https://img/ana.png' },
  });

  beforeEach(() => {
    localStorage.removeItem('zetho:celebrated-badges');
    toast = { show: jasmine.createSpy('show') };
    repository = { getNotifications: jasmine.createSpy('getNotifications') };
    TestBed.configureTestingModule({
      providers: [
        InAppNotificationStore,
        BadgeCelebration,
        { provide: GameplaySessionsRepository, useValue: repository },
        { provide: NotificationStore, useValue: toast },
        { provide: AuthStore, useValue: { profile: () => ({ gamertag: 'ana' }) } },
      ],
    });
  });

  afterEach(() => localStorage.removeItem('zetho:celebrated-badges'));

  it('mostra um aviso com a insígnia, as moedas e o atalho para o catálogo', async () => {
    repository.getNotifications.and.resolveTo([badgeRow('n1')]);
    const store = TestBed.inject(InAppNotificationStore);

    await store.loadNotifications();

    expect(toast.show).toHaveBeenCalledTimes(1);
    const shown = toast.show.calls.mostRecent().args[0];
    expect(shown.message).toContain('Crítico Ativo');
    expect(shown.message).toContain('+25 Z-Coins');
    expect(shown.action).toEqual({
      label: 'Ver conquistas',
      link: ['/player', 'ana', 'conquistas'],
      queryParams: { insignia: 'reviews_5' },
    });
    // Aviso do sistema não exibe a própria pessoa como remetente nem vira Jogatina.
    expect(store.notifications()[0].senderGamertag).toBeUndefined();
    expect(store.notifications()[0].sessionId).toBeUndefined();
  });

  it('não repete o aviso ao recarregar nem para insígnias já lidas', async () => {
    repository.getNotifications.and.resolveTo([
      badgeRow('n1'),
      badgeRow('n2', true),
    ]);
    const store = TestBed.inject(InAppNotificationStore);

    await store.loadNotifications();
    await store.loadNotifications();

    expect(toast.show).toHaveBeenCalledTimes(1);
  });

  it('lembra o aviso entre sessões do mesmo aparelho', async () => {
    localStorage.setItem('zetho:celebrated-badges', JSON.stringify(['n1']));
    repository.getNotifications.and.resolveTo([badgeRow('n1')]);

    await TestBed.inject(InAppNotificationStore).loadNotifications();

    expect(toast.show).not.toHaveBeenCalled();
  });

  it('ignora outros tipos de notificação', async () => {
    repository.getNotifications.and.resolveTo([
      { ...badgeRow('n3'), type: 'game_comment' },
    ]);

    await TestBed.inject(InAppNotificationStore).loadNotifications();

    expect(toast.show).not.toHaveBeenCalled();
  });
});
