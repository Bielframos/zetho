import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject, Subject } from 'rxjs';
import { SocialApi } from '../../../../shared/infra/social-api';
import { AuthStore } from '../../../auth/auth.store';
import { InAppNotificationStore } from '../in-app-notification.store';
import { PushDeviceStore, WEB_PUSH_PUBLIC_KEY } from './push-device.store';

const fakeSubscription = (endpoint = 'https://fcm.googleapis.com/fcm/send/a') =>
  ({
    endpoint,
    toJSON: () => ({
      endpoint,
      expirationTime: null,
      keys: { p256dh: 'p256', auth: 'secret' },
    }),
  }) as unknown as PushSubscription;

describe('PushDeviceStore', () => {
  let current: BehaviorSubject<PushSubscription | null>;
  let swPush: {
    isEnabled: boolean;
    messages: Subject<object>;
    subscription: BehaviorSubject<PushSubscription | null>;
    requestSubscription: jasmine.Spy;
    unsubscribe: jasmine.Spy;
  };
  let request: jasmine.Spy;
  let user: ReturnType<typeof signal<{ $id: string } | null>>;
  let permission: NotificationPermission;
  let inbox: { loadNotifications: jasmine.Spy };

  function setup(options: { key?: string; swEnabled?: boolean } = {}) {
    current = new BehaviorSubject<PushSubscription | null>(null);
    swPush = {
      isEnabled: options.swEnabled ?? true,
      messages: new Subject<object>(),
      subscription: current,
      requestSubscription: jasmine.createSpy('requestSubscription').and.callFake(async () => {
        const subscription = fakeSubscription();
        current.next(subscription);
        return subscription;
      }),
      unsubscribe: jasmine.createSpy('unsubscribe').and.callFake(async () => current.next(null)),
    };
    request = jasmine.createSpy('request').and.resolveTo({});
    inbox = { loadNotifications: jasmine.createSpy('loadNotifications').and.resolveTo() };
    user = signal<{ $id: string } | null>(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: SwPush, useValue: swPush },
        { provide: SocialApi, useValue: { request } },
        { provide: AuthStore, useValue: { user } },
        { provide: WEB_PUSH_PUBLIC_KEY, useValue: options.key ?? 'B'.padEnd(87, 'a') },
        { provide: InAppNotificationStore, useValue: inbox },
      ],
    });
    return TestBed.inject(PushDeviceStore);
  }

  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  };

  beforeEach(() => {
    permission = 'default';
    spyOnProperty(Notification, 'permission', 'get').and.callFake(() => permission);
  });

  it('stays hidden without the public key or the service worker', () => {
    const withoutKey = setup({ key: '' });
    withoutKey.init();
    expect(withoutKey.supported()).toBeFalse();

    TestBed.resetTestingModule();
    const withoutWorker = setup({ swEnabled: false });
    withoutWorker.init();
    expect(withoutWorker.supported()).toBeFalse();
  });

  it('subscribes this device and registers it in the API', async () => {
    const store = setup();
    store.init();
    expect(store.state()).toBe('off');

    await store.enable();
    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'B'.padEnd(87, 'a'),
    });
    expect(request).toHaveBeenCalledWith(
      'api/notifications/push/subscriptions',
      'POST',
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/a',
        keys: { p256dh: 'p256', auth: 'secret' },
      },
    );
    expect(store.state()).toBe('on');
  });

  it('undoes the local subscription when the API refuses it', async () => {
    const store = setup();
    store.init();
    request.and.rejectWith(new Error('503'));
    await expectAsync(store.enable()).toBeRejected();
    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(store.state()).toBe('off');
  });

  it('reports a blocked permission instead of failing', async () => {
    const store = setup();
    store.init();
    swPush.requestSubscription.and.callFake(async () => {
      permission = 'denied';
      throw new Error('denied');
    });
    await store.enable();
    expect(store.state()).toBe('denied');
    expect(request).not.toHaveBeenCalled();
  });

  it('unsubscribes this device in the API and in the browser', async () => {
    const store = setup();
    store.init();
    await store.enable();
    await store.disable();
    expect(request).toHaveBeenCalledWith(
      'api/notifications/push/subscriptions/remove',
      'POST',
      { endpoint: 'https://fcm.googleapis.com/fcm/send/a' },
    );
    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(store.state()).toBe('off');
  });

  it('stops this device from receiving the previous account after sign-out', async () => {
    const store = setup();
    current.next(fakeSubscription());
    store.init();
    user.set({ $id: 'u1' });
    await settle();
    // Ao entrar, a inscrição existente é confirmada para a sessão.
    expect(request).toHaveBeenCalledWith(
      'api/notifications/push/subscriptions',
      'POST',
      jasmine.objectContaining({ endpoint: 'https://fcm.googleapis.com/fcm/send/a' }),
    );

    user.set(null);
    await settle();
    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(store.state()).toBe('off');
  });

  it('refreshes the panel when a push arrives with the app open', async () => {
    const store = setup();
    store.init();
    user.set({ $id: 'u1' });
    await settle();
    swPush.messages.next({ notification: { title: 'Oi' } });
    expect(inbox.loadNotifications).toHaveBeenCalledTimes(1);
  });
});
