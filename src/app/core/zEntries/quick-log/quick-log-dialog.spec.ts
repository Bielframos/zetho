import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthStore } from '../../auth/auth.store';
import { GameService } from '../../games/games.service';
import { NotificationStore } from '../../system/notifications/notification.store';
import { GameQuickEntryStore } from '../../../shared/ui/game-card/game-quick-entry.store';
import { EntryLogSheet } from '../entry-log/entry-log-sheet.service';
import { UiQuickLogDialog } from './quick-log-dialog';
import { QuickLogDialog } from './quick-log-dialog.service';
import { QuickLogDialogStore } from './quick-log-dialog.store';

describe('Registrar (quick log dialog)', () => {
  const celeste = {
    $id: 'g1',
    name: 'Celeste',
    releaseYear: '2018',
    releaseDate: '2018-01-25T00:00:00.000+00:00',
  };
  const future = {
    $id: 'g2',
    name: 'Jogo Futuro',
    releaseYear: '2999',
    releaseDate: '2999-01-01T00:00:00.000+00:00',
  };
  let fixture: ComponentFixture<UiQuickLogDialog>;
  let dialog: UiQuickLogDialog;
  let store: QuickLogDialogStore;
  let searchGame: jasmine.Spy;
  let quick: jasmine.SpyObj<GameQuickEntryStore>;
  let sheetOpen: jasmine.Spy;
  let notify: jasmine.Spy;
  let authenticated: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    searchGame = jasmine
      .createSpy('searchGame')
      .and.resolveTo({ rows: [celeste, future], total: 2 });
    quick = jasmine.createSpyObj<GameQuickEntryStore>('quick', ['load', 'save']);
    quick.load.and.resolveTo(null);
    quick.save.and.callFake(async (game, _entry, status) => ({
      gameId: game.$id,
      ownerFingerprint: 'f1',
      status,
    }) as any);
    sheetOpen = jasmine
      .createSpy('open')
      .and.resolveTo({ entry: null, detailsSaved: false, rating: null });
    notify = jasmine.createSpy('show');
    authenticated = signal(true);
    TestBed.configureTestingModule({
      imports: [UiQuickLogDialog],
      providers: [
        { provide: GameService, useValue: { searchGame } },
        { provide: GameQuickEntryStore, useValue: quick },
        { provide: EntryLogSheet, useValue: { open: sheetOpen } },
        { provide: NotificationStore, useValue: { show: notify } },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => authenticated(),
            profile: () => (authenticated() ? { fingerprint: 'f1' } : null),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(UiQuickLogDialog);
    dialog = fixture.componentInstance;
    store = TestBed.inject(QuickLogDialogStore);
    fixture.detectChanges();
  });

  const wait = (ms = 300) => new Promise((done) => setTimeout(done, ms));
  const render = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const key = (name: string) =>
    dialog.onSearchKeydown(new KeyboardEvent('keydown', { key: name }));

  async function searchFor(text: string) {
    store.open({}, null);
    await render();
    dialog.onQuery(text);
    await wait();
    await render();
  }

  it('is mounted once by the service and opened from anywhere', () => {
    const service = TestBed.inject(QuickLogDialog);
    service.open({ query: 'cel' });
    expect(service.isOpen()).toBeTrue();
    expect(store.session()?.query).toBe('cel');
    service.close();
    expect(service.isOpen()).toBeFalse();
  });

  it('asks visitors to sign in instead of opening', () => {
    authenticated.set(false);
    TestBed.inject(QuickLogDialog).open();
    expect(store.session()).toBeNull();
    expect(notify).toHaveBeenCalled();
  });

  it('search → status → sheet in three interactions, keyboard only', async () => {
    const trigger = document.createElement('button');
    store.open({}, trigger);
    await render();
    dialog.onQuery('cel');
    await wait();
    await render();
    expect(searchGame).toHaveBeenCalledOnceWith('cel', { pageSize: 8 });
    expect(dialog.searchState()).toBe('ready');
    // 1) Enter escolhe o resultado ativo (o primeiro).
    key('Enter');
    await render();
    expect(dialog.selected()?.$id).toBe('g1');
    // 2) Zerei fecha o diálogo e 3) abre a folha já salvando o status.
    await dialog.choose('completed');
    expect(store.session()).toBeNull();
    expect(sheetOpen).toHaveBeenCalledOnceWith(
      celeste,
      jasmine.objectContaining({ status: 'completed', returnFocus: trigger }),
    );
    expect(quick.save).not.toHaveBeenCalled();
  });

  it('shows the same four statuses as the game page, plus the wishlist apart', async () => {
    await searchFor('cel');
    dialog.select(celeste);
    await render();
    const root: HTMLElement = fixture.nativeElement;
    const picker = Array.from(
      root.querySelectorAll('ui-status-picker button'),
    ).map((b) => b.textContent!.trim());
    expect(picker).toEqual(['Zerei', 'Biblioteca', 'Jogando', 'Dropei']);
    expect(root.textContent).toContain('lista de desejos');
  });

  it('moves through results with the arrow keys', async () => {
    await searchFor('jogo');
    expect(dialog.active()).toBe(0);
    key('ArrowDown');
    expect(dialog.active()).toBe(1);
    key('ArrowDown');
    expect(dialog.active()).toBe(0);
    key('ArrowUp');
    expect(dialog.active()).toBe(1);
  });

  it('offers the wishlist and saves it without opening the sheet', async () => {
    await searchFor('cel');
    dialog.select(celeste);
    await render();
    await dialog.choose('wishlist');
    expect(quick.save).toHaveBeenCalledOnceWith(celeste as any, null, 'wishlist');
    expect(sheetOpen).not.toHaveBeenCalled();
    expect(store.session()).toBeNull();
  });

  it('never toggles off a status the game already has', async () => {
    quick.load.and.resolveTo({ gameId: 'g1', ownerFingerprint: 'f1', status: 'backlog' } as any);
    await searchFor('cel');
    dialog.select(celeste);
    await render();
    await dialog.choose('backlog');
    expect(quick.save).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'info' }),
    );
  });

  it('only allows the wishlist for unreleased games', async () => {
    await searchFor('jogo');
    dialog.select(future);
    await render();
    expect(dialog.canChoose('completed')).toBeFalse();
    expect(dialog.canChoose('wishlist')).toBeTrue();
    const root: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(
        root.querySelectorAll<HTMLButtonElement>('ui-status-picker button'),
      ).every((b) => b.disabled),
    ).toBeTrue();
    await dialog.choose('completed');
    expect(sheetOpen).not.toHaveBeenCalled();
  });

  it('ignores a slower, older search response', async () => {
    let resolveOld!: (value: unknown) => void;
    searchGame.and.returnValues(
      new Promise((done) => (resolveOld = done)),
      Promise.resolve({ rows: [future], total: 1 }),
    );
    store.open({}, null);
    await render();
    dialog.onQuery('cel');
    await wait();
    dialog.onQuery('jogo');
    await wait();
    resolveOld({ rows: [celeste], total: 1 });
    await wait(10);
    expect(dialog.results().map((game) => game.$id)).toEqual(['g2']);
  });

  it('shows the empty and error states', async () => {
    searchGame.and.resolveTo({ rows: [], total: 0 });
    await searchFor('zzz');
    expect(dialog.searchState()).toBe('empty');
    searchGame.and.rejectWith(new Error('offline'));
    dialog.retrySearch();
    await wait();
    expect(dialog.searchState()).toBe('error');
  });

  it('opens straight on the status step for a given game', async () => {
    store.open({ game: celeste }, null);
    await render();
    expect(dialog.selected()).toEqual(celeste);
    expect(dialog.fixedGame()).toBeTrue();
    expect(searchGame).not.toHaveBeenCalled();
  });
});
