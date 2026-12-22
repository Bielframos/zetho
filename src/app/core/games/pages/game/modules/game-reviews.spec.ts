import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../../auth/auth.store';
import { RatingRow, RatingsService } from '../../../../ratings/ratings.service';
import { GameController } from '../../../game.controller';
import { GameStore } from '../../../game.store';
import { UiGameReviews } from './game-reviews';

describe('Editor de críticas', () => {
  const mine: RatingRow = {
    $id: 'review',
    gameId: 'a',
    ownerFingerprint: 'user',
    $createdAt: '',
    $updatedAt: '',
    content: '<p>Minha crítica</p>',
    rating: 4.5,
    containsSpoilers: true,
  };

  function setup(getMyRating: () => Promise<RatingRow | null>) {
    const game = signal({ $id: 'a', ratingAvg: 4 });
    TestBed.configureTestingModule({
      providers: [
        { provide: GameStore, useValue: { currentGame: game } },
        { provide: GameController, useValue: {} },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => true,
            profile: () => ({ $id: 'user' }),
          },
        },
        {
          provide: RatingsService,
          useValue: {
            getRatings: async () => ({ items: [], totalPages: 1 }),
            getMyRating,
          },
        },
      ],
    }).overrideComponent(UiGameReviews, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(UiGameReviews);
    fixture.detectChanges();
    return { fixture, game, reviews: fixture.componentInstance };
  }

  it('preserva o rascunho e a nota se a média do mesmo jogo mudar', async () => {
    const { fixture, game, reviews } = setup(async () => mine);
    await fixture.whenStable();
    reviews.toggleForm();
    reviews.editContent.set('<p>Em edição</p>');
    game.set({ $id: 'a', ratingAvg: 4.3 });
    fixture.detectChanges();
    expect(reviews.showForm()).toBeTrue();
    expect(reviews.editContent()).toBe('<p>Em edição</p>');
    expect(reviews.editRating()).toBe(4.5);
    expect(reviews.editSpoiler()).toBeTrue();
  });

  it('ignora uma crítica antiga ao trocar de jogo e voltar', async () => {
    let resolve!: (rating: RatingRow) => void;
    const first = new Promise<RatingRow>((done) => (resolve = done));
    const load = jasmine
      .createSpy()
      .and.returnValues(first, Promise.resolve(null), Promise.resolve(mine));
    const { fixture, game, reviews } = setup(load);
    expect(reviews.loadingMine()).toBeTrue();
    game.set({ $id: 'b', ratingAvg: 3 });
    fixture.detectChanges();
    game.set({ $id: 'a', ratingAvg: 4 });
    fixture.detectChanges();
    resolve({ ...mine, rating: 1 });
    await fixture.whenStable();
    expect(reviews.loadingMine()).toBeFalse();
    expect(reviews.myRating()?.rating).toBe(4.5);
  });
});
