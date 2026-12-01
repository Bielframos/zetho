import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ProfileStatsService } from '../../stats/profile-stats.service';
import type { ProfileStats } from '../../stats/profile-stats.types';
import { ProfileStatsPage } from './stats';

function stats(overrides: Partial<ProfileStats> = {}): ProfileStats {
  return {
    profile: { id: 'pa', gamertag: 'ana' },
    generatedAt: '2026-11-30T12:00:00.000Z',
    coverage: {
      entriesRead: 3,
      ratingsRead: 2,
      entryLimit: 2000,
      ratingLimit: 2000,
      partial: false,
    },
    totals: {
      games: 3,
      completed: 2,
      playing: 1,
      backlog: 0,
      dropped: 0,
      playtimeMinutes: 1500,
      gamesWithPlaytime: 2,
      replays: 0,
    },
    completedByYear: [
      { year: 2026, count: 2 },
      { year: 2024, count: 1 },
    ],
    undatedCompleted: 0,
    topGenres: [{ id: 'g', slug: 'rpg', name: 'RPG', count: 3 }],
    topPlatforms: [{ key: 'ps5', name: 'PlayStation 5', count: 2 }],
    ratings: {
      count: 2,
      average: 4.25,
      distribution: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((value) => ({
        value,
        count: value === 4 || value === 4.5 ? 1 : 0,
      })),
    },
    completionTypes: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('ProfileStatsPage', () => {
  const current = signal<any>({ $id: 'pa', gamertag: 'ana', fingerprint: 'fp-a' });
  let load: jasmine.Spy;

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  async function open(waitStable = true) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'player/:gamertag/estatisticas', component: ProfileStatsPage },
        ]),
        { provide: ProfileStatsService, useValue: { stats: load } },
        { provide: ProfileStore, useValue: { current } },
        { provide: ProfileLayoutStore, useValue: { sidebarComponent: signal(null) } },
        {
          provide: AuthStore,
          useValue: { profile: () => null, user: () => null, isAuthenticated: () => false },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(
      '/player/ana/estatisticas',
      ProfileStatsPage,
    );
    if (waitStable) await harness.fixture.whenStable();
    else await settle();
    harness.detectChanges();
    return { harness, component };
  }

  const text = (harness: RouterTestingHarness) =>
    (harness.routeNativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');

  beforeEach(() => {
    current.set({ $id: 'pa', gamertag: 'ana', fingerprint: 'fp-a' });
    load = jasmine.createSpy('stats');
  });

  it('shows highlights and accessible charts, and no link to the removed yearly page', async () => {
    load.and.resolveTo(stats());
    const { harness } = await open();
    const page = text(harness);

    expect(load).toHaveBeenCalledWith('fp-a');
    expect(page).toContain('25 h');
    expect(page).toContain('25 horas');
    expect(page).toContain('4,3');
    expect(page).toContain('Zerados por ano');
    expect(page).toContain('RPG');
    expect(page).toContain('PlayStation 5');
    expect(page).toContain('Nota 4,5: 1 avaliação');
    expect(
      (harness.routeNativeElement as HTMLElement).querySelector('a[href*="/retrospectiva"]'),
    ).toBeNull();
  });

  it('shows an empty state for a profile without records', async () => {
    load.and.resolveTo(
      stats({
        totals: { ...stats().totals, games: 0, completed: 0, playing: 0, playtimeMinutes: 0, gamesWithPlaytime: 0 },
        ratings: { ...stats().ratings, count: 0, average: null },
      }),
    );
    const { harness } = await open();
    expect(text(harness)).toContain('Ainda não há estatísticas');
  });

  it('shows an error with a retry that loads again', async () => {
    load.and.rejectWith(new Error('offline'));
    const { harness, component } = await open();
    expect(text(harness)).toContain('Não foi possível carregar as estatísticas');

    load.and.resolveTo(stats());
    component.retry();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(load).toHaveBeenCalledTimes(2);
    expect(text(harness)).toContain('Gêneros mais jogados');
  });

  it('discards a stale response after switching profiles A → B → A', async () => {
    const first = deferred<ProfileStats>();
    load.and.returnValues(first.promise, Promise.resolve(stats({ profile: { id: 'pb', gamertag: 'bia' } })), Promise.resolve(stats()));
    const { harness, component } = await open(false);

    current.set({ $id: 'pb', gamertag: 'bia', fingerprint: 'fp-b' });
    harness.detectChanges();
    await settle();
    current.set({ $id: 'pa', gamertag: 'ana', fingerprint: 'fp-a' });
    harness.detectChanges();
    await settle();

    first.resolve(stats({ totals: { ...stats().totals, games: 999 } }));
    await settle();
    harness.detectChanges();

    expect(load.calls.allArgs()).toEqual([['fp-a'], ['fp-b'], ['fp-a']]);
    expect(component.stats()?.totals.games).toBe(3);
  });
});
