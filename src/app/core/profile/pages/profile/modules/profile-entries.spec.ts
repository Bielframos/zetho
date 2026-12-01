import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { UiUserLibGrid } from './profile-entries';
import { UiGameCard } from '../../../../../shared/ui/game-card/game-card';
import { ZEntriesController } from '../../../../zEntries/zEntries.controller';
import { ProfileStore } from '../../../../userProfiles/profile.store';
import { GameRepository } from '../../../../games/games.repository';

@Component({ selector: 'ui-game-card', template: '{{game()?.name}}' })
class GameCardStub {
  game = input<any>();
  transitionScope = input<string>();
  transitionItemId = input<string>();
  priority = input(false);
  showEntryStatus = input(true);
}

describe('Profile entry groups', () => {
  function setup(
    own = false,
    suggestions: any[] = [{ $id: 'suggestion', name: 'Example', slug: 'example' }],
    profile: Record<string, unknown> = { $id: 'owner' },
  ) {
    const controller = {
      status: signal('completed'),
      grouping: signal('none'),
      initialLoading: signal(false),
      loaded: signal(true),
      loadingMore: signal(false),
      entries: signal<any[] | null>([]),
      groups: signal<any[]>([]),
      errors: signal<Record<string, unknown>>({}),
      hasMore: signal(false),
      offset: signal(0),
    };
    const findBySlugs = jasmine.createSpy().and.resolveTo(suggestions);
    TestBed.configureTestingModule({
      imports: [UiUserLibGrid],
      providers: [
        provideRouter([]),
        { provide: ZEntriesController, useValue: controller },
        { provide: ProfileStore, useValue: { itsMe: () => own, current: () => profile } },
        { provide: GameRepository, useValue: { findBySlugs } },
      ],
    }).overrideComponent(UiUserLibGrid, {
      remove: { imports: [UiGameCard] }, add: { imports: [GameCardStub] },
    });
    return { controller, findBySlugs, fixture: TestBed.createComponent(UiUserLibGrid) };
  }

  it('renders sections and prioritizes covers only in the first group', () => {
    const { controller, fixture } = setup();
    const a = { $id: 'a', game: { name: 'First' } }, b = { $id: 'b', game: { name: 'Second' } };
    controller.entries.set([a, b]);
    controller.groups.set([
      { key: '2026', label: '2026', entries: [a] },
      { key: '2025', label: '2025', entries: [b] },
    ]);
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll('h2')].map((heading: any) => heading.textContent.trim()))
      .toEqual(['2026', '2025']);
    expect(fixture.debugElement.queryAll(By.directive(GameCardStub)).map(card => card.componentInstance.priority()))
      .toEqual([true, false]);
  });

  it('offers "Compartilhar biblioteca" only to the owner, with profile totals and visible covers', () => {
    const profile = {
      $id: 'owner', gamertag: 'ana', avatarUrl: null,
      totalsCompleted: 4, totalsPlaying: 2, totalsDropped: 1, totalsWishlist: 3, totalsBacklog: 5,
    };
    const entries = [
      { $id: 'a', game: { name: 'First', coverUrl: 'https://img/a.jpg' } },
      { $id: 'b', game: { name: 'Second', coverUrl: null } },
    ];
    const owner = setup(true, [], profile);
    owner.controller.entries.set(entries);
    owner.fixture.detectChanges();
    const button = [...owner.fixture.nativeElement.querySelectorAll('button')]
      .find((item: HTMLButtonElement) => item.getAttribute('aria-label') === 'Compartilhar biblioteca');
    expect(button).toBeDefined();
    expect(owner.fixture.componentInstance.libraryShareData()).toEqual({
      kind: 'library',
      author: { gamertag: 'ana', avatarUrl: null },
      covers: ['https://img/a.jpg'],
      counts: { completed: 4, playing: 2, dropped: 1, wishlist: 3 },
    });
    expect(owner.fixture.nativeElement.querySelector('ui-share-modal')).not.toBeNull();
    TestBed.resetTestingModule();

    const visitor = setup(false, [], profile);
    visitor.controller.entries.set(entries);
    visitor.fixture.detectChanges();
    expect(visitor.fixture.nativeElement.querySelector('[aria-label="Compartilhar biblioteca"]')).toBeNull();
    expect(visitor.fixture.nativeElement.querySelector('ui-share-modal')).toBeNull();
  });

  it('renders the subtle grouping toolbar without the floating button and updates URL while preserving status', async () => {
    const { fixture } = setup();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?t=completed');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-controls="profile-entry-grouping"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('#profile-entry-grouping')).toBeNull();

    const button: HTMLElement = fixture.nativeElement.querySelector('ui-select button');
    expect(button.getAttribute('title')).toContain('Recentes · sem agrupamento');
    expect(fixture.nativeElement.querySelector('label').classList).toContain('sr-only');

    fixture.nativeElement.querySelector('ui-select button').click();
    fixture.detectChanges();
    const options = fixture.nativeElement.querySelectorAll('ui-select [role="option"]');
    expect(options[0].textContent).toContain('Recentes · sem agrupamento');
    options[2].click();
    await fixture.whenStable();
    expect(router.parseUrl(router.url).queryParams).toEqual({ t: 'completed', group: 'alphabetical' });
  });

  it('shows the status filters as icon links in one bar with the grouping and share actions', async () => {
    const profile = {
      $id: 'owner', gamertag: 'ana', totalsCompleted: 4, totalsPlaying: 2,
      totalsDropped: 1, totalsWishlist: 3, totalsBacklog: 5,
    };
    const { controller, fixture } = setup(true, [], profile);
    controller.status.set('playing');
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?group=alphabetical');
    fixture.detectChanges();

    const links: HTMLAnchorElement[] = [
      ...fixture.nativeElement.querySelectorAll('nav[aria-label="Status da biblioteca"] a'),
    ];
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Zerados · 4', 'Biblioteca · 5', 'Jogando · 2', 'Dropados · 1', 'Lista de desejos · 3',
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, null, 'true', null, null]);
    expect(links[2].textContent).toContain('2');
    expect(links[0].textContent?.trim()).toBe('');

    // Mesma regra de antes: o filtro vive em ?t=, preservando o agrupamento.
    expect(links[4].getAttribute('href')).toBe('/player/ana?group=alphabetical&t=wishlist');
    expect(fixture.nativeElement.querySelector('ui-select')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Compartilhar biblioteca"]')).not.toBeNull();
  });

  it('loads the own-profile suggestion after a successful empty page with zero offset', async () => {
    const { controller, fixture, findBySlugs } = setup(true);
    controller.loaded.set(false);
    fixture.detectChanges();
    expect(findBySlugs).not.toHaveBeenCalled();
    controller.loaded.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(controller.offset()).toBe(0);
    expect(findBySlugs).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Você tem muita cara de quem joga Example');
    const h2 = fixture.nativeElement.querySelector('h2');
    expect(h2).not.toBeNull();
    expect(h2.textContent).toContain('Você tem muita cara de quem joga Example');
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(0);
  });

  it('does not suggest a game when the entries request failed', () => {
    const { controller, fixture, findBySlugs } = setup(true);
    controller.errors.set({ loadMore: new Error('offline') });
    fixture.detectChanges();
    expect(findBySlugs).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role=alert]')).not.toBeNull();
  });

  it('renders skeleton cards while initialLoading is true', () => {
    const { controller, fixture } = setup();
    controller.initialLoading.set(true);
    fixture.detectChanges();
    const skeletonSlots = fixture.nativeElement.querySelectorAll('.aspect-3\\/4');
    expect(skeletonSlots.length).toBe(12);
  });

  it('renders UiEmptyState for another user profile when library is empty without h1 tags', () => {
    const { fixture } = setup(false);
    fixture.detectChanges();
    const h2 = fixture.nativeElement.querySelector('h2');
    expect(h2).not.toBeNull();
    expect(h2.textContent).toContain('Nenhum jogo registrado');
    expect(fixture.nativeElement.textContent).toContain('Este jogador ainda não registrou nenhum jogo.');
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(0);
  });

  it('renders UiEmptyState with action button when own library is empty and has no suggestion', async () => {
    const { controller, fixture } = setup(true, []);
    controller.loaded.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const h2 = fixture.nativeElement.querySelector('h2');
    expect(h2).not.toBeNull();
    expect(h2.textContent).toContain('Seu perfil está quieto demais.');
    expect(fixture.nativeElement.textContent).toContain('Registre um jogo antes que a gente tire conclusões precipitadas.');
    const action = fixture.nativeElement.querySelector('a[href="/buscar"]');
    expect(action).not.toBeNull();
    expect(action.textContent).toContain('Buscar um jogo');
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(0);
  });

  it('renders call-to-action with h2 and link to /buscar when entries is null', () => {
    const { controller, fixture } = setup(false);
    controller.entries.set(null);
    fixture.detectChanges();

    const h2 = fixture.nativeElement.querySelector('h2');
    expect(h2).not.toBeNull();
    expect(h2.textContent).toContain('Cada jogo tem uma história, comece a sua.');
    const link = fixture.nativeElement.querySelector('a[href="/buscar"]');
    expect(link).not.toBeNull();
    expect(link.textContent).toContain('Buscar um jogo');
    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(0);
  });
});
