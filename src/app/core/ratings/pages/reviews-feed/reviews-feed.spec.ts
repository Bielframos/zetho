import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../../auth/auth.store';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { RatingFeedRow, RatingsFeedResponse, RatingsService } from '../../ratings.service';
import { ReviewsFeedPage } from './reviews-feed';

function review(id: string, content?: string): RatingFeedRow {
  return {
    $id: id,
    $createdAt: '2026-11-01T12:00:00.000Z',
    $updatedAt: '2026-11-01T12:00:00.000Z',
    gameId: 'game-1',
    ownerFingerprint: 'player-1',
    rating: 4,
    content,
    game: null,
    author: null,
  };
}

describe('ReviewsFeedPage', () => {
  const getRatingsFeed = jasmine.createSpy<RatingsService['getRatingsFeed']>();

  beforeEach(() => {
    getRatingsFeed.calls.reset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RatingsService, useValue: { getRatingsFeed } },
        { provide: AuthStore, useValue: { isAuthenticated: () => false, profile: () => null } },
        { provide: NotificationStore, useValue: {} },
      ],
    });
  });

  function servePages(...pages: RatingFeedRow[][]) {
    const total = pages.reduce((count, items) => count + items.length, 0);
    getRatingsFeed.and.callFake(async (page = 1, pageSize = 12): Promise<RatingsFeedResponse> => ({
      items: pages[page - 1],
      total,
      page,
      pageSize,
      totalPages: pages.length,
    }));
  }

  it('skips pages without written reviews during initial load and infinite scroll', async () => {
    servePages(
      [{ ...review('title-only'), title: 'Só um título' }, review('blank', '  ')],
      [review('first-written', '<p>Gostei muito.</p>')],
      [review('empty-paragraph', '<p></p>')],
      [review('nonbreaking-space', '<p>&nbsp;<br></p>'), review('second-written', 'Valeu a pena.')],
    );
    const fixture = TestBed.createComponent(ReviewsFeedPage);
    await fixture.whenStable();

    const page = fixture.componentInstance;
    expect(page.reviews().map(({ $id }) => $id)).toEqual(['first-written']);

    await page.loadMore();
    fixture.detectChanges();

    expect(getRatingsFeed.calls.allArgs()).toEqual([[1, 12], [2, 12], [3, 12], [4, 12]]);
    expect(page.hasMore()).toBeFalse();
    expect(fixture.nativeElement.querySelectorAll('article').length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Gostei muito.');
    expect(fixture.nativeElement.textContent).toContain('Valeu a pena.');
  });

  it('shows the empty state after exhausting pages of ratings without text', async () => {
    servePages([review('score-only')], [review('empty-html', '<p><br></p>')]);
    const fixture = TestBed.createComponent(ReviewsFeedPage);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('article')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Nenhuma review publicada ainda.');
  });
});
