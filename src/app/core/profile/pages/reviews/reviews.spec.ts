import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { AuthStore } from '../../../auth/auth.store';
import {
  RatingFeedRow,
  RatingsFeedResponse,
  RatingsService,
} from '../../../ratings/ratings.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ProfileReviewsPage } from './reviews';

function row(id: string, overrides: Partial<RatingFeedRow> = {}): RatingFeedRow {
  return {
    $id: id,
    gameId: 'g1',
    ownerFingerprint: 'fp',
    rating: 4,
    title: `Título ${id}`,
    content: `<p>Texto ${id}</p>`,
    $createdAt: '2026-11-01T12:00:00.000Z',
    $updatedAt: '2026-11-01T12:00:00.000Z',
    voteCount: 0,
    game: { $id: 'g1', name: 'Jogo', slug: 'jogo', coverUrl: null },
    author: { $id: 'pa', gamertag: 'ana', avatarUrl: null },
    ...overrides,
  };
}

function page(items: RatingFeedRow[], extra: Partial<RatingsFeedResponse> = {}): RatingsFeedResponse {
  return { items, total: items.length, page: 1, pageSize: 12, totalPages: 1, ...extra };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('ProfileReviewsPage', () => {
  const current = signal<any>({ $id: 'pa', gamertag: 'ana' });
  let getProfileRatings: jasmine.Spy;

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  async function open(url = '/player/ana/reviews', waitStable = true) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'player/:gamertag/reviews', component: ProfileReviewsPage },
        ]),
        { provide: RatingsService, useValue: { getProfileRatings } },
        { provide: ProfileStore, useValue: { current } },
        { provide: ProfileLayoutStore, useValue: { sidebarComponent: signal(null) } },
        {
          provide: AuthStore,
          useValue: {
            user: () => null,
            profile: () => null,
            isAuthenticated: () => false,
          },
        },
        { provide: NotificationStore, useValue: { show: jasmine.createSpy() } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(url, ProfileReviewsPage);
    if (waitStable) await harness.fixture.whenStable();
    else await settle();
    harness.detectChanges();
    return { harness, component };
  }

  beforeEach(() => {
    current.set({ $id: 'pa', gamertag: 'ana' });
    getProfileRatings = jasmine.createSpy('getProfileRatings');
  });

  it('loads the profile reviews and reloads by votes from the URL', async () => {
    getProfileRatings.and.callFake(async (_id: string, _page: number, _size: number, sort: string) =>
      page([row(sort === 'top' ? 'top-1' : 'recent-1')]),
    );
    const { harness, component } = await open();
    expect(getProfileRatings).toHaveBeenCalledWith('pa', 1, 12, 'recent');
    expect(harness.routeNativeElement?.textContent).toContain('Título recent-1');
    expect(harness.routeNativeElement?.textContent).toContain('1 review');

    await harness.navigateByUrl('/player/ana/reviews?ordem=votadas');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(component.sort()).toBe('top');
    expect(getProfileRatings).toHaveBeenCalledWith('pa', 1, 12, 'top');
    expect(harness.routeNativeElement?.textContent).toContain('Título top-1');
  });

  it('ignores a late answer from a previous profile (A → B → A)', async () => {
    const first = deferred<RatingsFeedResponse>();
    getProfileRatings.and.callFake((id: string) =>
      id === 'pa' && getProfileRatings.calls.count() === 1
        ? first.promise
        : Promise.resolve(page([row(`${id}-fresh`)])),
    );
    const { harness, component } = await open('/player/ana/reviews', false);

    current.set({ $id: 'pb', gamertag: 'bia' });
    harness.detectChanges();
    await settle();
    current.set({ $id: 'pa', gamertag: 'ana' });
    harness.detectChanges();
    await settle();
    expect(getProfileRatings.calls.allArgs().map((args) => args[0])).toEqual(['pa', 'pb', 'pa']);

    first.resolve(page([row('stale')]));
    await settle();
    harness.detectChanges();
    expect(component.reviews().map((review) => review.$id)).toEqual(['pa-fresh']);
  });

  it('shows empty and error states, with retry', async () => {
    getProfileRatings.and.rejectWith(new Error('offline'));
    const { harness } = await open();
    const root = () => harness.routeNativeElement as HTMLElement;
    expect(root().textContent).toContain('Não foi possível carregar as reviews.');

    getProfileRatings.and.resolveTo(page([]));
    (root().querySelector('[role="alert"] button') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(root().textContent).toContain('Nenhuma review ainda');
  });

  it('keeps spoiler reviews collapsed', async () => {
    getProfileRatings.and.resolveTo(
      page([row('s', { title: 'Segredo do final', content: '<p>Segredo</p>', containsSpoilers: true })]),
    );
    const { harness } = await open();
    const text = harness.routeNativeElement?.textContent ?? '';
    expect(text).not.toContain('Segredo');
    expect(text).toContain('Esta review contém spoilers');
  });

  it('loads the next page and keeps what is already listed', async () => {
    getProfileRatings.and.callFake(async (_id: string, pageNumber: number) =>
      pageNumber === 1
        ? page([row('a')], { total: 2, totalPages: 2 })
        : page([row('a'), row('b')], { page: 2, total: 2, totalPages: 2 }),
    );
    const { component } = await open();
    expect(component.hasMore()).toBeTrue();
    await component.loadMore();
    expect(component.reviews().map((review) => review.$id)).toEqual(['a', 'b']);
    expect(component.hasMore()).toBeFalse();
  });
});
