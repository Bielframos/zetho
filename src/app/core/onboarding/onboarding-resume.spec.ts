import { signal } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../auth/auth.store';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { safeLocalStorage } from '../../utils/platform-storage';
import { OnboardingResume } from './onboarding-resume';

describe('Onboarding resume invitation', () => {
  it('shows saved progress only for its owner and links to onboarding', async () => {
    const profile = signal({ fingerprint: 'owner-a' });
    spyOn(safeLocalStorage, 'getItem').and.callFake((key) =>
      key === 'zetho:onboarding:v2:owner-a'
        ? JSON.stringify({ step: 2, games: [] })
        : null,
    );
    TestBed.configureTestingModule({
      imports: [OnboardingResume],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { profile, user: signal(null) } },
      ],
    });
    const fixture = TestBed.createComponent(OnboardingResume);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a')?.getAttribute('href')).toBe(
      '/comecar',
    );

    profile.set({ fingerprint: 'owner-b' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('aside')).toBeNull();
  });

  it('loads a remote invitation and removes it on focus after completion', fakeAsync(() => {
    const owner = 'resume-remote-test';
    const cacheKey = `zetho:onboarding:v3:${owner}`;
    let preference: unknown = {
      revision: 'started',
      completedRun: null,
      draft: { step: 2, games: [], status: 'playing' },
    };
    const read: jasmine.Spy = spyOn(appwrite.account, 'get');
    read.and.callFake(async () => ({
      $id: 'account',
      prefs: { zethoOnboarding: preference },
    }));
    TestBed.configureTestingModule({
      imports: [OnboardingResume],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: {
          profile: signal({ fingerprint: owner }),
          user: signal({ $id: 'account', prefs: {} }),
          sessionVersion: signal(0),
        } },
      ],
    });

    try {
      const fixture = TestBed.createComponent(OnboardingResume);
      fixture.detectChanges();
      // afterNextRender habilita o efeito de sincronização no ciclo seguinte.
      fixture.detectChanges();
      flushMicrotasks();
      fixture.detectChanges();
      expect(read).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('aside')).not.toBeNull();

      preference = { revision: 'finished', completedRun: 'finished', draft: null };
      window.dispatchEvent(new Event('focus'));
      flushMicrotasks();
      fixture.detectChanges();
      expect(read).toHaveBeenCalledTimes(2);
      expect(fixture.nativeElement.querySelector('aside')).toBeNull();
    } finally {
      safeLocalStorage.removeItem(cacheKey);
      safeLocalStorage.removeItem(`${cacheKey}:synced`);
    }
  }));
});
