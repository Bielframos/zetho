import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import { FounderDirectory } from '../../../../shared/ui/founder-badge';
import { AuthStore } from '../../../auth/auth.store';
import { SeoService } from '../../../system/seo/seo.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { ProfileComparisonPage } from './comparison';
import { ComparisonService } from './comparison.service';
import { ComparisonSummary, compatibility, compatibilityLabel } from './compatibility';

const summary = (overrides: Partial<ComparisonSummary> = {}): ComparisonSummary => ({
  myGames: 40,
  otherGames: 20,
  commonGames: 10,
  commonRated: 4,
  ratingDifferenceSum: 3,
  ...overrides,
});

describe('compatibility formula', () => {
  it('weights library overlap at 40% and rating closeness at 60%', () => {
    // overlap = 10 / min(40, 20) = 50%; average gap = 3 / 4 = 0,75 star
    // agreement = 1 − 0,75 / 4,5 = 83,3%; score = 0,4·50 + 0,6·83,3 = 70
    expect(compatibility(summary())).toEqual({
      status: 'ready',
      score: 70,
      label: 'Muita afinidade',
      overlap: 50,
      agreement: 83,
      averageGap: 0.8,
      commonGames: 10,
      commonRated: 4,
      libraryBase: 20,
    });
  });

  it('is stable: the same input always gives the same result, regardless of who compares', () => {
    const a = compatibility(summary());
    const b = compatibility(summary());
    const swapped = compatibility(summary({ myGames: 20, otherGames: 40 }));
    expect(b).toEqual(a);
    expect(swapped).toEqual(a);
  });

  it('reaches 100 for identical libraries and ratings, and stays within 0–100', () => {
    expect(
      compatibility(
        summary({ myGames: 12, otherGames: 12, commonGames: 12, commonRated: 12, ratingDifferenceSum: 0 }),
      ),
    ).toEqual(jasmine.objectContaining({ score: 100, label: 'Almas gêmeas nos games' }));
    const opposite = compatibility(
      summary({ commonGames: 3, myGames: 500, otherGames: 500, commonRated: 3, ratingDifferenceSum: 13.5 }),
    );
    expect(opposite.status === 'ready' && opposite.score).toBe(0);
    // Inconsistent input (more in common than in a library) is clamped.
    const clamped = compatibility(summary({ commonGames: 50, myGames: 10, otherGames: 10, commonRated: 0 }));
    expect(clamped.status === 'ready' && clamped.score).toBe(100);
  });

  it('uses only the overlap while there are fewer than 3 ratings in common', () => {
    const result = compatibility(summary({ commonRated: 2, ratingDifferenceSum: 9 }));
    expect(result).toEqual(
      jasmine.objectContaining({ status: 'ready', score: 50, agreement: null, averageGap: 4.5 }),
    );
  });

  it('counts small libraries as at least 10 games so tiny overlaps are not inflated', () => {
    const result = compatibility(
      summary({ myGames: 3, otherGames: 300, commonGames: 3, commonRated: 0 }),
    );
    expect(result).toEqual(jasmine.objectContaining({ score: 30, libraryBase: 10 }));
  });

  it('returns the "few games" state below 3 games in common', () => {
    expect(compatibility(summary({ commonGames: 2 }))).toEqual({
      status: 'few',
      commonGames: 2,
      needed: 3,
    });
    expect(compatibility(summary({ commonGames: Number.NaN }))).toEqual({
      status: 'few',
      commonGames: 0,
      needed: 3,
    });
  });

  it('labels the score bands', () => {
    expect([0, 20, 40, 60, 80].map(compatibilityLabel)).toEqual([
      'Gostos bem diferentes',
      'Alguma afinidade',
      'Boa afinidade',
      'Muita afinidade',
      'Almas gêmeas nos games',
    ]);
  });
});

describe('Comparison page compatibility index', () => {
  const load = jasmine.createSpy('load');
  const page = (extra: Record<string, unknown> = {}) => ({
    me: { id: 'me', gamertag: 'Me', avatarUrl: null },
    other: { id: 'peer', gamertag: 'Peer', avatarUrl: null },
    rows: [],
    total: 0,
    offset: 0,
    limit: 20,
    ...extra,
  });

  async function render() {
    TestBed.configureTestingModule({
      imports: [ProfileComparisonPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ gamertag: 'Peer' })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            profile: signal({ $id: 'me', gamertag: 'Me', fingerprint: 'own', avatarUrl: null }),
            isAuthenticated: signal(true),
            activeTheme: () => null,
          },
        },
        { provide: ComparisonService, useValue: { load } },
        { provide: ZEntryService, useValue: {} },
        { provide: SeoService, useValue: { apply: () => {} } },
        { provide: NotificationStore, useValue: { show: () => {} } },
        {
          provide: FounderDirectory,
          useValue: { numbers: signal(new Map()), load: () => Promise.resolve() },
        },
      ],
    });
    const fixture = TestBed.createComponent(ProfileComparisonPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => load.calls.reset());

  it('highlights the score with its explanation and a share button', async () => {
    load.and.resolveTo(page({ summary: summary() }));
    const fixture = await render();
    const text = fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('70%');
    expect(text).toContain('Muita afinidade');
    expect(text).toContain('Como calculamos');
    expect(text).toContain('10 de 20');
    expect(
      fixture.nativeElement.querySelector('button[aria-label="Compartilhar compatibilidade"]'),
    ).not.toBeNull();
    expect(fixture.componentInstance.shareData()).toEqual({
      kind: 'compatibility',
      author: { gamertag: 'Me', avatarUrl: null },
      other: { gamertag: 'Peer', avatarUrl: null },
      score: 70,
      commonGames: 10,
      commonRated: 4,
    });
  });

  it('explains when there are too few games in common, without a share button', async () => {
    load.and.resolveTo(page({ summary: summary({ commonGames: 1 }) }));
    const fixture = await render();
    const text = fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Poucos jogos em comum para calcular');
    expect(text).toContain('Vocês têm 1 jogo em comum');
    expect(fixture.componentInstance.shareData()).toBeNull();
    expect(fixture.nativeElement.querySelector('ui-share-modal')).toBeNull();
  });

  it('hides the index against an API that does not send the summary yet', async () => {
    load.and.resolveTo(page());
    const fixture = await render();
    expect(fixture.componentInstance.compat()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Compatibilidade');
  });
});
