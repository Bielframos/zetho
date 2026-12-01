import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SocialApi } from '../../../../shared/infra/social-api';
import { AuthStore } from '../../../auth/auth.store';
import { NotificationPreferencesSection } from './notification-preferences';
import { PushDeviceStore } from '../push/push-device.store';
import {
  NotificationPreferencesStore,
  NotificationPreferencesView,
} from './notification-preferences.store';

const view = (
  overrides: Partial<NotificationPreferencesView> = {},
): NotificationPreferencesView => ({
  preferences: {
    social: { inApp: true, email: true, push: true },
    sessions: { inApp: true, email: true, push: true },
    releases: { inApp: true, push: true },
    news: { email: true },
  },
  channels: {
    social: ['inApp', 'email', 'push'],
    sessions: ['inApp', 'email', 'push'],
    releases: ['inApp', 'push'],
    news: ['email'],
  },
  pushAvailable: false,
  ...overrides,
});

describe('NotificationPreferencesStore', () => {
  let request: jasmine.Spy;

  function setup() {
    request = jasmine.createSpy('request');
    TestBed.configureTestingModule({
      providers: [{ provide: SocialApi, useValue: { request } }],
    });
    return TestBed.inject(NotificationPreferencesStore);
  }

  it('loads and saves one channel at a time', async () => {
    const store = setup();
    request.and.resolveTo(view());
    await store.load();
    expect(store.status()).toBe('ready');

    const saved = view();
    saved.preferences.social.email = false;
    request.and.resolveTo(saved);
    await store.set('social', 'email', false);

    expect(request.calls.mostRecent().args.slice(0, 3)).toEqual([
      'api/notifications/preferences',
      'PATCH',
      { social: { email: false } },
    ]);
    expect(store.value('social', 'email')).toBeFalse();
    expect(store.value('social', 'inApp')).toBeTrue();
  });

  it('rolls back the switch when saving fails', async () => {
    const store = setup();
    request.and.resolveTo(view());
    await store.load();
    request.and.rejectWith(new Error('offline'));
    await expectAsync(store.set('news', 'email', false)).toBeRejected();
    expect(store.value('news', 'email')).toBeTrue();
    expect(store.isSaving('news', 'email')).toBeFalse();
  });

  it('hides itself against an API without the preferences route', async () => {
    const store = setup();
    request.and.rejectWith(Object.assign(new Error('Not Found'), { status: 404 }));
    await store.load();
    expect(store.status()).toBe('unavailable');
  });

  it('discards a response that arrives after the session changed', async () => {
    const store = setup();
    let resolve!: (value: NotificationPreferencesView) => void;
    request.and.returnValue(new Promise((r) => (resolve = r)));
    const pending = store.load();
    store.reset();
    resolve(view());
    await pending;
    expect(store.view()).toBeNull();
    expect(store.status()).toBe('idle');
  });
});

describe('NotificationPreferencesSection', () => {
  async function render(result: NotificationPreferencesView, deviceSupportsPush = false) {
    const request = jasmine.createSpy('request').and.resolveTo(result);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SocialApi, useValue: { request } },
        { provide: AuthStore, useValue: { user: signal({ $id: 'u1' }) } },
        {
          provide: PushDeviceStore,
          useValue: {
            canUsePush: () => deviceSupportsPush,
            supported: signal(deviceSupportsPush),
            state: signal('off'),
            busy: signal(false),
            init: () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(NotificationPreferencesSection);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, request, element: fixture.nativeElement as HTMLElement };
  }

  it('shows each category with only its channels and hides push without keys', async () => {
    const { element } = await render(view());
    const groups = Array.from(element.querySelectorAll('[role="group"]'));
    expect(
      groups.map((group) =>
        Array.from(group.querySelectorAll('label')).map((label) =>
          label.textContent!.trim(),
        ),
      ),
    ).toEqual([['No app', 'E-mail'], ['No app', 'E-mail'], ['No app'], ['E-mail']]);
    // Cabeçalho de colunas: só os canais disponíveis hoje; "–" onde a categoria não oferece.
    expect(
      Array.from(
        element.querySelectorAll('div[aria-hidden="true"] > span.text-center'),
      ).map((cell) => cell.textContent!.trim()),
    ).toEqual(['No app', 'E-mail']);
    expect(element.textContent).toContain('–');
    expect(element.querySelectorAll('input[role="switch"]').length).toBe(6);
    expect(element.textContent).toContain(
      'E-mails de conta (verificação, senha) sempre são enviados.',
    );
  });

  it('offers push when available and disables it while the panel channel is off', async () => {
    const result = view({ pushAvailable: true });
    result.preferences.releases.inApp = false;
    const { element } = await render(result, true);
    const releases = element.querySelectorAll('[role="group"]')[2];
    expect(element.textContent).toContain('Push');
    expect(releases.textContent).toContain('Ligue "No app" para receber push desta categoria.');
    const inputs = Array.from(releases.querySelectorAll('input'));
    expect(inputs.map((input) => input.disabled)).toEqual([false, true]);
    expect(inputs.map((input) => input.checked)).toEqual([false, true]);
    expect(element.textContent).toContain('Ativar neste aparelho');
  });

  it('hides push where this browser cannot receive it, even if the server can', async () => {
    const { element } = await render(view({ pushAvailable: true }), false);
    expect(element.textContent).not.toContain('Push');
  });

  it('shows a retry banner when the preferences cannot be loaded', async () => {
    const request = jasmine.createSpy('request').and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SocialApi, useValue: { request } },
        { provide: AuthStore, useValue: { user: signal({ $id: 'u1' }) } },
        {
          provide: PushDeviceStore,
          useValue: { canUsePush: () => false, supported: signal(false), init: () => undefined },
        },
      ],
    });
    const fixture = TestBed.createComponent(NotificationPreferencesSection);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar suas preferências.',
    );
    expect(element.textContent).toContain('Tentar novamente');
  });

  it('shows a skeleton while loading', async () => {
    const request = jasmine.createSpy('request').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SocialApi, useValue: { request } },
        { provide: AuthStore, useValue: { user: signal({ $id: 'u1' }) } },
        {
          provide: PushDeviceStore,
          useValue: { canUsePush: () => false, supported: signal(false), init: () => undefined },
        },
      ],
    });
    const fixture = TestBed.createComponent(NotificationPreferencesSection);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('ui-skeleton').length,
    ).toBeGreaterThan(0);
  });
});
