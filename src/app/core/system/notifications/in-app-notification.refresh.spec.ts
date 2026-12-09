import { TestBed } from '@angular/core/testing';
import { GameplaySessionsRepository } from '../../gameplay-sessions/gameplay-sessions.repository';
import {
  InAppNotificationStore,
  NOTIFICATIONS_FOCUS_GAP_MS,
  NOTIFICATIONS_REFRESH_MS,
} from './in-app-notification.store';

const row = (id: string, read = false) => ({
  $id: id,
  title: `Aviso ${id}`,
  body: '',
  type: 'entry_like',
  read,
  $createdAt: new Date().toISOString(),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('InAppNotificationStore auto refresh', () => {
  let visibility: DocumentVisibilityState;
  let repository: {
    getNotifications: jasmine.Spy;
    markNotificationAsRead: jasmine.Spy;
    deleteNotification: jasmine.Spy;
  };

  function setup() {
    repository = {
      getNotifications: jasmine.createSpy().and.resolveTo([row('a')]),
      markNotificationAsRead: jasmine.createSpy().and.resolveTo(),
      deleteNotification: jasmine.createSpy().and.resolveTo(),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: GameplaySessionsRepository, useValue: repository }],
    });
    return TestBed.inject(InAppNotificationStore);
  }

  const setVisibility = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    visibility = 'visible';
    spyOnProperty(document, 'visibilityState', 'get').and.callFake(
      () => visibility,
    );
  });

  afterEach(() => {
    TestBed.inject(InAppNotificationStore).clear();
    jasmine.clock().uninstall();
  });

  it('loads now and again at spaced intervals while the tab is visible', async () => {
    jasmine.clock().install();
    const store = setup();
    store.startAutoRefresh('profile-a');
    expect(repository.getNotifications).toHaveBeenCalledTimes(1);

    jasmine.clock().tick(NOTIFICATIONS_REFRESH_MS - 1);
    expect(repository.getNotifications).toHaveBeenCalledTimes(1);
    jasmine.clock().tick(1);
    expect(repository.getNotifications).toHaveBeenCalledTimes(2);
  });

  it('makes no requests while the tab is hidden and refreshes on return', async () => {
    jasmine.clock().install();
    const store = setup();
    jasmine.clock().mockDate(new Date());
    store.startAutoRefresh('profile-a');
    setVisibility('hidden');

    jasmine.clock().tick(NOTIFICATIONS_REFRESH_MS * 5);
    expect(repository.getNotifications).toHaveBeenCalledTimes(1);

    setVisibility('visible');
    expect(repository.getNotifications).toHaveBeenCalledTimes(2);

    // Ida e volta rápida não repete a leitura.
    setVisibility('hidden');
    jasmine.clock().tick(NOTIFICATIONS_FOCUS_GAP_MS - 1000);
    setVisibility('visible');
    expect(repository.getNotifications).toHaveBeenCalledTimes(2);
  });

  it('starts hidden without scheduling anything', async () => {
    jasmine.clock().install();
    visibility = 'hidden';
    const store = setup();
    store.startAutoRefresh('profile-a');
    jasmine.clock().tick(NOTIFICATIONS_REFRESH_MS * 3);
    expect(repository.getNotifications).toHaveBeenCalledTimes(1);
  });

  it('stops after sign-out', async () => {
    jasmine.clock().install();
    const store = setup();
    store.startAutoRefresh('profile-a');
    store.clear();
    jasmine.clock().tick(NOTIFICATIONS_REFRESH_MS * 3);
    setVisibility('visible');
    expect(repository.getNotifications).toHaveBeenCalledTimes(1);
  });

  it('discards a response from a previous session, including A → B → A', async () => {
    const store = setup();
    const slowA = deferred<unknown[]>();
    const b = deferred<unknown[]>();
    const freshA = deferred<unknown[]>();
    repository.getNotifications.and.returnValues(
      slowA.promise,
      b.promise,
      freshA.promise,
    );

    store.startAutoRefresh('profile-a');
    store.startAutoRefresh('profile-b');
    expect(store.notifications()).toEqual([]);
    store.clear();
    store.startAutoRefresh('profile-a');

    slowA.resolve([row('old-a')]);
    b.resolve([row('b')]);
    await flush();
    expect(store.notifications()).toEqual([]);

    freshA.resolve([row('a')]);
    await flush();
    expect(store.notifications().map((n) => n.id)).toEqual(['a']);
  });

  it('keeps a notice read or deleted locally while an older read is in flight', async () => {
    const store = setup();
    await store.loadNotifications();
    repository.getNotifications.and.resolveTo([]);
    repository.getNotifications.and.callFake(async () => [
      row('a'),
      row('gone'),
    ]);
    const pending = store.loadNotifications();
    await store.markAsRead('a');
    await store.deleteNotification('gone');
    await pending;

    expect(store.notifications().map((n) => [n.id, n.read])).toEqual([
      ['a', true],
    ]);
    expect(store.unreadCount()).toBe(0);
  });
});
