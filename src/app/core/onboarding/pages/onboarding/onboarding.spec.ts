import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { OnboardingPage } from './onboarding';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { RatingsService } from '../../../ratings/ratings.service';
import { DashboardService } from '../../../dashboard/dashboard.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { GameWithEntry } from '../../../../types';

const game = {
  $id: 'g1',
  name: 'A game',
  releaseDate: '2020-01-01',
  releaseYear: '2020',
} as GameWithEntry;
const key = 'zetho:onboarding:v2:me';

describe('OnboardingPage', () => {
  let page: OnboardingPage;
  let entries: { getEntry: jasmine.Spy; createEntryLog: jasmine.Spy };
  let ratings: {
    getMyRating: jasmine.Spy;
    upsertRating: jasmine.Spy;
    deleteRating: jasmine.Spy;
  };
  let search: jasmine.Spy;
  let getGames: jasmine.Spy;
  let navigate: jasmine.Spy;
  beforeEach(() => {
    localStorage.removeItem(key);
    entries = {
      getEntry: jasmine.createSpy().and.resolveTo(null),
      createEntryLog: jasmine
        .createSpy()
        .and.callFake(async (_owner, _id, _current, opts) => ({
          ...opts,
          gameId: 'g1',
          ownerFingerprint: 'me',
        })),
    };
    ratings = {
      getMyRating: jasmine.createSpy().and.resolveTo(null),
      upsertRating: jasmine.createSpy().and.resolveTo({}),
      deleteRating: jasmine.createSpy().and.resolveTo(),
    };
    search = jasmine.createSpy().and.resolveTo({ rows: [game] });
    getGames = jasmine.createSpy().and.resolveTo([]);
    navigate = jasmine.createSpy().and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate } },
        {
          provide: AuthStore,
          useValue: {
            user: signal(null),
            sessionVersion: signal(0),
            profile: signal({
              $id: 'me-profile',
              fingerprint: 'me',
              gamertag: 'player',
            }),
          },
        },
        { provide: GameService, useValue: { searchGame: search, getGames } },
        { provide: ZEntryService, useValue: entries },
        { provide: RatingsService, useValue: ratings },
        {
          provide: DashboardService,
          useValue: {
            getSuggestedConnections: jasmine
              .createSpy()
              .and.resolveTo({ items: [] }),
          },
        },
        { provide: NotificationStore, useValue: { show: jasmine.createSpy() } },
      ],
    });
    page = TestBed.runInInjectionContext(() => new OnboardingPage());
  });
  afterEach(() => {
    page.ngOnDestroy();
    localStorage.removeItem(key);
  });

  it('completes the release date of compact search results to block unreleased games', async () => {
    const year = new Date().getFullYear();
    const future = new Date();
    future.setDate(future.getDate() + 30);
    const compact = {
      $id: 'g9',
      name: 'Later this year',
      releaseYear: String(year),
    } as GameWithEntry;
    search.and.resolveTo({ rows: [compact] });
    getGames.and.resolveTo([
      { $id: 'g9', releaseDate: future.toISOString() },
    ]);
    await page.runSearch();
    expect(getGames).toHaveBeenCalledWith(['g9'], {
      summarized: true,
      pageSize: 1,
    });
    const [row] = page.results();
    expect(page.canPlay(row)).toBeFalse();
    await page.saveStatus(row, 'completed');
    expect(entries.createEntryLog).not.toHaveBeenCalled();
  });

  it('keeps results usable when release dates cannot be loaded', async () => {
    search.and.resolveTo({ rows: [{ $id: 'g8', name: 'X' } as GameWithEntry] });
    getGames.and.rejectWith(new Error('down'));
    await page.runSearch();
    expect(page.results().length).toBe(1);
  });

  it('renders saved statuses on the covers and keeps them reachable by keyboard', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const wishlisted = {
      ...game,
      zEntry: { status: 'wishlist' },
    } as GameWithEntry;
    fixture.componentInstance.results.set([
      wishlisted,
      { ...game, $id: 'new', name: 'New game' },
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const saved = el.querySelector('#cover-g1') as HTMLButtonElement;
    const fresh = el.querySelector('#cover-new') as HTMLButtonElement;
    expect(saved.tagName).toBe('BUTTON');
    expect(saved.getAttribute('aria-pressed')).toBe('true');
    expect(saved.textContent).toContain('Quero jogar');
    expect(fresh.getAttribute('aria-pressed')).toBe('false');
    expect(fresh.disabled).toBeFalse();
    expect(el.querySelector('#cover-hint-new')?.textContent).toContain(
      'marcar como Zerei',
    );
    const radios = el.querySelectorAll<HTMLInputElement>(
      'input[type="radio"][name="onboarding-status"]',
    );
    expect(Array.from(radios).map((r) => r.value)).toEqual([
      'completed',
      'playing',
      'wishlist',
    ]);
    expect(el.querySelector('select')).toBeNull();
    fixture.destroy();
  });

  it('marks a game with a single tap using the active status', async () => {
    const fixture = TestBed.createComponent(OnboardingPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.results.set([game]);
    fixture.detectChanges();
    const radio = fixture.nativeElement.querySelector(
      'input[value="playing"]',
    ) as HTMLInputElement;
    radio.click();
    (fixture.nativeElement.querySelector('#cover-g1') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(entries.createEntryLog).toHaveBeenCalledOnceWith('me', 'g1', null, {
      status: 'playing',
    });
    expect(component.statusFor(game)).toBe('playing');
    expect(component.announcement()).toBe('A game salvo como Jogando.');
    fixture.destroy();
  });

  it('changes the status with another active status and removes it on a repeated tap', async () => {
    await page.toggleGame(game);
    expect(page.statusFor(game)).toBe('completed');
    page.selectStatus('wishlist');
    entries.getEntry.and.resolveTo({ status: 'completed' });
    await page.toggleGame(page.results()[0] ?? game);
    expect(entries.createEntryLog.calls.mostRecent().args[3]).toEqual({
      status: 'wishlist',
    });
    expect(page.statusFor(game)).toBe('wishlist');
    entries.getEntry.and.resolveTo({ status: 'wishlist' });
    await page.toggleGame(game);
    expect(entries.createEntryLog.calls.mostRecent().args[3]).toEqual({
      status: null,
    });
    expect(page.markedCount()).toBe(0);
    expect(page.announcement()).toBe('A game removido da estante.');
  });

  it('removes a saved game from the shelf strip', async () => {
    await page.toggleGame(game);
    entries.getEntry.and.resolveTo({ status: 'completed' });
    await page.removeGame(page.markedList()[0]);
    expect(entries.createEntryLog.calls.mostRecent().args[3]).toEqual({
      status: null,
    });
    expect(page.markedCount()).toBe(0);
  });

  it('only accepts unreleased games as wishlist', async () => {
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const unreleased = {
      $id: 'g7',
      name: 'Soon',
      releaseDate: future.toISOString(),
      releaseYear: String(future.getFullYear()),
    } as GameWithEntry;
    expect(page.coverAction(unreleased)).toBe('blocked');
    await page.toggleGame(unreleased);
    expect(entries.createEntryLog).not.toHaveBeenCalled();
    expect(page.announcement()).toContain('ainda não foi lançado');
    page.selectStatus('wishlist');
    expect(page.coverAction(unreleased)).toBe('add');
    await page.toggleGame(unreleased);
    expect(entries.createEntryLog).toHaveBeenCalledOnceWith('me', 'g7', null, {
      status: 'wishlist',
    });
  });

  it('does not announce a save that failed', async () => {
    entries.createEntryLog.and.rejectWith(new Error('offline'));
    await page.toggleGame(game);
    expect(page.announcement()).toBe('');
    expect(page.markedCount()).toBe(0);
    expect(page.actionError()).toContain('Não foi possível');
  });

  it('remembers the active status in the resume draft', async () => {
    page.selectStatus('wishlist');
    expect(JSON.parse(localStorage.getItem(key)!).status).toBe('wishlist');
    const next = TestBed.runInInjectionContext(() => new OnboardingPage());
    await next.restore();
    expect(next.activeStatus()).toBe('wishlist');
    localStorage.setItem(
      key,
      JSON.stringify({ step: 1, games: [], status: 'dropped' }),
    );
    const invalid = TestBed.runInInjectionContext(() => new OnboardingPage());
    await invalid.restore();
    expect(invalid.activeStatus()).toBe('completed');
    next.ngOnDestroy();
    invalid.ngOnDestroy();
  });

  it('saves the chosen status and removes it on the server, preserving unrelated attributes', async () => {
    const existing = { status: 'playing', liked: true };
    entries.getEntry.and.resolveTo(existing);
    await page.saveStatus(game, 'completed');
    expect(entries.createEntryLog).toHaveBeenCalledWith('me', 'g1', existing, {
      status: 'completed',
    });
    expect(page.markedList()[0].zEntry?.liked).toBeTrue();
    await page.saveStatus(game, null);
    expect(entries.createEntryLog).toHaveBeenCalledWith('me', 'g1', existing, {
      status: null,
    });
    expect(page.markedCount()).toBe(0);
  });

  it('does not add a failed save to the shelf and supports retry', async () => {
    entries.createEntryLog.and.rejectWith(new Error('offline'));
    await page.saveStatus(game, 'wishlist');
    expect(page.markedCount()).toBe(0);
    expect(page.actionError()).toContain('Não foi possível');
    entries.createEntryLog.and.resolveTo({ status: 'wishlist' });
    await page.retry();
    expect(page.markedCount()).toBe(1);
  });

  it('deduplicates writes and prevents leaving while a save is pending', async () => {
    let finish!: (value: object) => void;
    entries.createEntryLog.and.returnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    const saving = page.saveStatus(game, 'playing');
    await Promise.resolve();
    await page.saveStatus(game, 'completed');
    page.goToStep(2);
    await page.leave(true);
    expect(page.step()).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(entries.createEntryLog).toHaveBeenCalledTimes(1);
    finish({ status: 'playing' });
    await saving;
  });

  it('restores only this user context and reloads authoritative entries and ratings', async () => {
    localStorage.setItem(
      'zetho:onboarding:v2:other',
      JSON.stringify({ step: 4, games: [{ $id: 'other' }] }),
    );
    localStorage.setItem(key, JSON.stringify({ step: 2, games: [game] }));
    entries.getEntry.and.resolveTo({ status: 'playing' });
    ratings.getMyRating.and.resolveTo({ rating: 4.5 });
    await page.restore();
    expect(page.step()).toBe(2);
    expect(page.ratings()['g1']).toBe(4.5);
    expect(entries.getEntry).toHaveBeenCalledOnceWith('me', 'g1');
    expect(page.markedCount()).toBe(1);
    localStorage.removeItem('zetho:onboarding:v2:other');
  });

  it('does not erase resume data after a failed restore', async () => {
    const saved = JSON.stringify({ step: 2, games: [game] });
    localStorage.setItem(key, saved);
    entries.getEntry.and.rejectWith(new Error('offline'));
    await page.restore();
    expect(page.restoreError()).toBeTrue();
    await page.leave();
    expect(localStorage.getItem(key)).toBe(saved);
  });

  it('persists an empty onboarding on configure later, and clears it only after successful completion navigation', async () => {
    await page.leave();
    expect(JSON.parse(localStorage.getItem(key)!).step).toBe(1);
    expect(navigate).toHaveBeenCalledWith(['/buscar']);
    navigate.and.resolveTo(false);
    await page.leave(true);
    expect(localStorage.getItem(key)).not.toBeNull();
    navigate.and.resolveTo(true);
    await page.leave(true);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('opens the shelf in a tab containing the selected games', async () => {
    await page.saveStatus(game, 'wishlist');
    await page.leave(true);
    expect(navigate).toHaveBeenCalledWith(['/player', 'player'], {
      queryParams: { t: 'wishlist' },
    });
    expect(page.rateableGames().length).toBe(0);
  });

  it('keeps confirmed ratings across navigation and after a failed update', async () => {
    await page.saveStatus(game, 'playing');
    await page.rateGame('g1', 4.5);
    page.goToStep(1);
    page.goToStep(2);
    expect(page.ratings()['g1']).toBe(4.5);
    ratings.upsertRating.and.rejectWith(new Error('offline'));
    await page.rateGame('g1', 2);
    expect(page.ratings()['g1']).toBe(4.5);
    await page.rateGame('g1', 0);
    expect(ratings.deleteRating).toHaveBeenCalledWith('g1');
    expect(page.ratings()['g1']).toBe(0);
  });

  it('ignores stale search responses when a newer query was typed', async () => {
    let resolve!: (value: object) => void;
    search.and.returnValue(new Promise((done) => (resolve = done)));
    const oldSearch = page.runSearch();
    page.onQueryInput('new');
    resolve({ rows: [game] });
    await oldSearch;
    expect(page.results()).toEqual([]);
  });

});
