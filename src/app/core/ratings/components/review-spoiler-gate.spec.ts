import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../auth/auth.store';
import { NotificationStore } from '../../system/notifications/notification.store';
import { SocialApi } from '../../../shared/infra/social-api';
import { ReviewsFeedPage } from '../pages/reviews-feed/reviews-feed';
import { RatingFeedRow, RatingRow, RatingsService } from '../ratings.service';

const SECRET = 'O vilão era o irmão desde o começo';

function review(overrides: Partial<RatingFeedRow>): RatingFeedRow {
  return {
    $id: 'r1',
    gameId: 'g1',
    ownerFingerprint: 'f1',
    rating: 4,
    $createdAt: '2026-11-01T12:00:00.000Z',
    $updatedAt: '2026-11-01T12:00:00.000Z',
    voteCount: 0,
    game: { $id: 'g1', name: 'Jogo', slug: 'jogo', coverUrl: null },
    author: { $id: 'p1', gamertag: 'ana', avatarUrl: null },
    ...overrides,
  };
}

describe('Review spoiler gate on /reviews', () => {
  async function render(items: RatingFeedRow[]) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RatingsService,
          useValue: {
            getRatingsFeed: jasmine.createSpy().and.resolveTo({
              items,
              total: items.length,
              page: 1,
              pageSize: 12,
              totalPages: 1,
            }),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => false,
            profile: () => null,
            user: () => null,
          },
        },
        { provide: NotificationStore, useValue: { show: jasmine.createSpy() } },
        {
          provide: SocialApi,
          useValue: { requestPublic: jasmine.createSpy().and.resolveTo([]) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReviewsFeedPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('keeps title and text of a spoiler review out of the DOM until revealed', async () => {
    const fixture = await render([
      review({
        $id: 'spoiler',
        title: `Título com ${SECRET}`,
        content: `<p>${SECRET}</p>`,
        containsSpoilers: true,
      }),
    ]);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).not.toContain(SECRET);
    expect(root.textContent).toContain('Esta review contém spoilers');
    // A nota continua visível.
    expect(root.textContent).toContain('4.0');

    const button = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mostrar review'),
    )!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('review-text-spoiler');

    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('#review-text-spoiler')?.textContent).toContain(
      SECRET,
    );

    button.click();
    fixture.detectChanges();
    expect(root.textContent).not.toContain(SECRET);
  });

  it('shows reviews without the flag (including older ones) as before', async () => {
    const fixture = await render([
      review({ $id: 'old', title: 'Antiga', content: '<p>Texto aberto</p>' }),
      review({
        $id: 'new',
        title: 'Nova',
        content: '<p>Também aberto</p>',
        containsSpoilers: false,
      }),
    ]);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Texto aberto');
    expect(root.textContent).toContain('Também aberto');
    expect(root.textContent).not.toContain('contém spoilers');
  });
});

describe('Review share card with spoilers', () => {
  async function shareDataFor(mine: Partial<RatingRow>) {
    const { UiGameReviews } = await import(
      '../../games/pages/game/modules/game-reviews'
    );
    const { GameStore } = await import('../../games/game.store');
    const { GameController } = await import('../../games/game.controller');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RatingsService,
          useValue: {
            getRatings: jasmine.createSpy().and.resolveTo({
              items: [],
              total: 0,
              page: 1,
              pageSize: 8,
              totalPages: 0,
            }),
            getMyRating: jasmine.createSpy().and.resolveTo(null),
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => false, profile: () => null },
        },
        { provide: GameStore, useValue: { currentGame: () => ({ $id: 'g1', name: 'Jogo', coverUrl: null, releaseYear: '2020' }) } },
        { provide: GameController, useValue: { isUpcomingRelease: () => false } },
      ],
    }).overrideComponent(UiGameReviews, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(UiGameReviews);
    fixture.componentInstance.myRating.set({
      $id: 'mine',
      gameId: 'g1',
      ownerFingerprint: 'f1',
      rating: 5,
      $createdAt: '',
      $updatedAt: '',
      ...mine,
    });
    return fixture.componentInstance.reviewShareData();
  }

  it('shares only rating, game and author when the review is marked', async () => {
    const data = await shareDataFor({
      title: SECRET,
      content: `<p>${SECRET}</p>`,
      containsSpoilers: true,
    });
    expect(data).toEqual(jasmine.objectContaining({ kind: 'review', rating: 5, content: null }));
  });

  it('keeps the excerpt for reviews without spoilers', async () => {
    const data = await shareDataFor({ title: 'Recomendo', content: '<p>Bom</p>' });
    expect(data).toEqual(jasmine.objectContaining({ content: 'Recomendo' }));
  });
});
