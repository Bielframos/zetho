import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { GameWithEntry } from '../../types';
import { OnboardingDraft, OnboardingProgressStore } from './onboarding-progress.store';

describe('OnboardingProgressStore', () => {
  const owner = 'progress-test';
  const legacyKey = `zetho:onboarding:v2:${owner}`;
  const cacheKey = `zetho:onboarding:v3:${owner}`;
  const draft: OnboardingDraft = {
    step: 2,
    status: 'playing',
    games: [{ $id: 'game', name: 'Game' } as GameWithEntry],
  };
  let prefs: Record<string, unknown>;
  let read: jasmine.Spy;
  let write: jasmine.Spy;
  let sessionVersion: ReturnType<typeof signal<number>>;

  const clearCache = () => {
    for (const key of [legacyKey, cacheKey, `${cacheKey}:synced`])
      localStorage.removeItem(key);
  };

  const device = () => TestBed.runInInjectionContext(() => new OnboardingProgressStore());

  beforeEach(() => {
    clearCache();
    prefs = { color: 'blue' };
    sessionVersion = signal(0);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: {
          user: signal({ $id: 'account', prefs: {} }),
          profile: signal({ fingerprint: owner }),
          sessionVersion,
        } },
      ],
    });
    read = spyOn(appwrite.account, 'get');
    read.and.callFake(async () => ({ $id: 'account', prefs }));
    write = spyOn(appwrite.account, 'updatePrefs');
    write.and.callFake(async ({ prefs: next }) => {
      prefs = next;
      return { $id: 'account', prefs };
    });
  });

  afterEach(clearCache);

  it('migrates old local progress and restores it on a second device without touching other preferences', async () => {
    localStorage.setItem(legacyKey, JSON.stringify(draft));
    const first = device();
    await first.refresh(owner);
    expect(prefs['color']).toBe('blue');
    expect(localStorage.getItem(legacyKey)).toBeNull();

    clearCache();
    const second = device();
    await second.refresh(owner);
    expect(second.draft(owner)).toEqual(jasmine.objectContaining({ step: 2, status: 'playing' }));
    expect(second.draft(owner)?.games.map((game) => game.$id)).toEqual(['game']);
  });

  it('does not resurrect a stale local draft after completion elsewhere', async () => {
    const first = device();
    await first.save(owner, draft, null);
    const second = device();
    await second.refresh(owner);
    await second.save(owner, null, null);

    write.calls.reset();
    await first.save(owner, { ...draft, step: 3 }, null);
    expect(first.draft(owner)).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it('retains an offline edit and retries it without losing other preferences', async () => {
    const store = device();
    await store.save(owner, draft, null);
    read.and.rejectWith(new Error('offline'));
    await store.save(owner, { ...draft, step: 3 }, null);
    expect(store.draft(owner)?.step).toBe(3);

    prefs = { ...prefs, title: 'New title' };
    read.and.callFake(async () => ({ $id: 'account', prefs }));
    await store.refresh(owner);
    expect(prefs['title']).toBe('New title');
    expect(prefs['zethoOnboarding']).toEqual(jasmine.objectContaining({
      draft: jasmine.objectContaining({ step: 3 }),
    }));
  });

  it('keeps the last local choice when a previous preference write is still in flight', async () => {
    let started!: () => void;
    const startedWriting = new Promise<void>((resolve) => { started = resolve; });
    let release!: () => void;
    const previous = new Promise<void>((resolve) => { release = resolve; });
    write.and.callFake(async ({ prefs: next }) => {
      if (write.calls.count() === 1) {
        started();
        await previous;
      }
      prefs = next;
      return { $id: 'account', prefs };
    });

    const store = device();
    const first = store.save(owner, draft, null);
    await startedWriting;
    const second = store.save(owner, { ...draft, status: 'wishlist', step: 3 }, null);
    release();
    await Promise.all([first, second]);
    expect(prefs['zethoOnboarding']).toEqual(jasmine.objectContaining({
      draft: jasmine.objectContaining({ step: 3, status: 'wishlist' }),
    }));
  });

  it('discards an account read started before the same account signed back in', async () => {
    let release!: (value: unknown) => void;
    read.and.returnValue(new Promise((resolve) => { release = resolve; }));
    const store = device();
    const syncing = store.save(owner, draft, null);
    await Promise.resolve();
    sessionVersion.update((version) => version + 2);
    release({ $id: 'account', prefs });
    await syncing;
    expect(write).not.toHaveBeenCalled();
  });
});
