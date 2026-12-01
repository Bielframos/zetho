import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { AuthStore } from '../../auth/auth.store';
import { QuickLogDialog } from '../../zEntries/quick-log/quick-log-dialog.service';
import {
  PWA_INSTALL_DISMISS_MS,
  PWA_INSTALL_DISMISSED_KEY,
  PwaInstallStore,
} from './pwa-install.store';
import { PwaShortcuts } from './pwa-shortcuts';
import { PwaUpdateStore } from './pwa-update.store';

function fakeInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = jasmine.createSpy('prompt').and.resolveTo();
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  return { event, prompt };
}

describe('PwaInstallStore', () => {
  let routerEvents: Subject<unknown>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  function setup() {
    routerEvents = new Subject();
    authenticated = signal(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events: routerEvents } },
        { provide: AuthStore, useValue: { isAuthenticated: authenticated } },
      ],
    });
    const store = TestBed.inject(PwaInstallStore);
    store.init();
    return store;
  }

  function navigate(times: number) {
    for (let i = 0; i < times; i++) {
      routerEvents.next(new NavigationEnd(i, `/p${i}`, `/p${i}`));
    }
  }

  beforeEach(() => localStorage.removeItem(PWA_INSTALL_DISMISSED_KEY));
  afterEach(() => localStorage.removeItem(PWA_INSTALL_DISMISSED_KEY));

  it('never invites when the browser does not offer installation', () => {
    const store = setup();
    navigate(5);
    expect(store.canShowInvite()).toBeFalse();
  });

  it('waits for engagement and a signed-in person before inviting', () => {
    const store = setup();
    const { event } = fakeInstallPrompt('accepted');
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBeTrue();
    expect(store.canShowInvite()).toBeFalse();

    navigate(3);
    expect(store.canShowInvite()).toBeTrue();

    authenticated.set(false);
    expect(store.canShowInvite()).toBeFalse();
  });

  it('remembers a dismissal and keeps the invite hidden', () => {
    const store = setup();
    window.dispatchEvent(fakeInstallPrompt('accepted').event);
    navigate(3);
    store.dismiss();
    expect(store.canShowInvite()).toBeFalse();
    expect(Number(localStorage.getItem(PWA_INSTALL_DISMISSED_KEY))).toBeGreaterThan(0);

    TestBed.resetTestingModule();
    const again = setup();
    window.dispatchEvent(fakeInstallPrompt('accepted').event);
    navigate(3);
    expect(again.canShowInvite()).toBeFalse();
  });

  it('invites again once the dismissal is old enough', () => {
    localStorage.setItem(
      PWA_INSTALL_DISMISSED_KEY,
      String(Date.now() - PWA_INSTALL_DISMISS_MS - 1000),
    );
    const store = setup();
    window.dispatchEvent(fakeInstallPrompt('accepted').event);
    navigate(3);
    expect(store.canShowInvite()).toBeTrue();
  });

  it('opens the native prompt and treats a refusal as a dismissal', async () => {
    const store = setup();
    const { event, prompt } = fakeInstallPrompt('dismissed');
    window.dispatchEvent(event);
    navigate(3);

    await store.install();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(store.canShowInvite()).toBeFalse();
    expect(localStorage.getItem(PWA_INSTALL_DISMISSED_KEY)).not.toBeNull();
  });

  it('hides the invite after the app is installed', () => {
    const store = setup();
    window.dispatchEvent(fakeInstallPrompt('accepted').event);
    navigate(3);
    window.dispatchEvent(new Event('appinstalled'));
    expect(store.canShowInvite()).toBeFalse();
  });

  it('does nothing on the server', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: Router, useValue: { events: new Subject() } },
        { provide: AuthStore, useValue: { isAuthenticated: signal(true) } },
      ],
    });
    const store = TestBed.inject(PwaInstallStore);
    store.init();
    const { event } = fakeInstallPrompt('accepted');
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBeFalse();
    expect(store.canShowInvite()).toBeFalse();
  });
});

describe('PwaUpdateStore', () => {
  let versionUpdates: Subject<VersionEvent>;
  let unrecoverable: Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>;
  let swUpdate: jasmine.SpyObj<SwUpdate>;

  function setup(enabled = true) {
    versionUpdates = new Subject();
    unrecoverable = new Subject();
    swUpdate = jasmine.createSpyObj<SwUpdate>(
      'SwUpdate',
      ['activateUpdate', 'checkForUpdate'],
      {
        isEnabled: enabled,
        versionUpdates: versionUpdates.asObservable(),
        unrecoverable: unrecoverable.asObservable(),
      },
    );
    swUpdate.activateUpdate.and.resolveTo(true);
    swUpdate.checkForUpdate.and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [{ provide: SwUpdate, useValue: swUpdate }],
    });
    const store = TestBed.inject(PwaUpdateStore);
    store.init();
    return store;
  }

  it('stays idle without a service worker', () => {
    TestBed.configureTestingModule({});
    const store = TestBed.inject(PwaUpdateStore);
    store.init();
    expect(store.state()).toBe('idle');
  });

  it('announces a downloaded version without reloading on its own', () => {
    const store = setup();
    versionUpdates.next({
      type: 'VERSION_DETECTED',
      version: { hash: 'b' },
    });
    expect(store.state()).toBe('idle');

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    expect(store.state()).toBe('ready');
    expect(swUpdate.activateUpdate).not.toHaveBeenCalled();
  });

  it('lets the person postpone the reload', () => {
    const store = setup();
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    store.postpone();
    expect(store.postponedByUser()).toBeTrue();
    expect(swUpdate.activateUpdate).not.toHaveBeenCalled();
  });

  it('flags an unrecoverable state, which cannot be postponed', () => {
    const store = setup();
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'hash' });
    store.postpone();
    expect(store.state()).toBe('broken');
    expect(store.postponedByUser()).toBeFalse();
  });

  it('checks for a new version when the tab comes back after a while', () => {
    setup();
    const clock = jasmine.clock();
    clock.install();
    clock.mockDate(new Date(Date.now() + 31 * 60 * 1000));
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      // Karma roda com a aba visível; um segundo evento logo depois não repete.
      document.dispatchEvent(new Event('visibilitychange'));
      expect(swUpdate.checkForUpdate).toHaveBeenCalledTimes(
        document.visibilityState === 'visible' ? 1 : 0,
      );
    } finally {
      clock.uninstall();
    }
  });
});

describe('PwaShortcuts', () => {
  it('opens the quick log from the "Registrar" shortcut and clears the URL', async () => {
    const routerEvents = new Subject<unknown>();
    const open = jasmine.createSpy('open');
    const router = {
      events: routerEvents,
      url: '/feed?acao=registrar&ref=x',
      parseUrl: (url: string) => {
        const [path, query = ''] = url.split('?');
        return {
          path,
          queryParams: Object.fromEntries(new URLSearchParams(query)),
        };
      },
      navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: AuthStore, useValue: { ready: Promise.resolve() } },
        { provide: QuickLogDialog, useValue: { open } },
      ],
    });
    TestBed.inject(PwaShortcuts).init();
    await new Promise((resolve) => setTimeout(resolve));

    const [tree, extras] = router.navigateByUrl.calls.mostRecent().args;
    expect(tree.queryParams).toEqual({ ref: 'x' });
    expect(extras).toEqual({ replaceUrl: true });
    expect(open).toHaveBeenCalledTimes(1);

    routerEvents.next(new NavigationEnd(2, '/feed?ref=x', '/feed?ref=x'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('manifest.webmanifest', () => {
  it('is valid JSON with shortcuts inside the app scope', async () => {
    const response = await fetch('/manifest.webmanifest');
    expect(response.ok).toBeTrue();
    const manifest = JSON.parse(await response.text());

    expect(manifest.name).toBe('Zetho');
    expect(manifest.description).toBe('Sua jornada gamer em um só lugar.');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThan(0);

    const shortcuts = manifest.shortcuts as {
      name: string;
      short_name: string;
      url: string;
    }[];
    expect(shortcuts.map((shortcut) => shortcut.short_name)).toEqual([
      'Buscar',
      'Registrar',
      'Jogatinas',
    ]);
    for (const shortcut of shortcuts) {
      expect(shortcut.name.length).toBeGreaterThan(0);
      expect(shortcut.url.startsWith(manifest.scope)).toBeTrue();
    }
    expect(shortcuts[1].url).toBe('/feed?acao=registrar');
  });
});
