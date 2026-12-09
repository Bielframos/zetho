import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../auth/auth.store';
import { NotificationStore } from '../../system/notifications/notification.store';
import { GameQuickEntryStore } from '../../../shared/ui/game-card/game-quick-entry.store';
import { ZEntryRow } from '../zEntries.types';
import { EntryLogSheet } from './entry-log-sheet.service';
import { EntryLogSheetHostRegistry } from './entry-log-sheet.host';
import { EntryLogSheetStore } from './entry-log-sheet.store';

describe('EntryLogSheet', () => {
  const game = { $id: 'g1', name: 'Celeste', releaseYear: '2018' };
  const saved = {
    $id: 'r1',
    gameId: 'g1',
    ownerFingerprint: 'f1',
    status: 'completed',
  } as ZEntryRow;
  let quick: jasmine.SpyObj<GameQuickEntryStore>;
  let notify: jasmine.Spy;
  let authenticated: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    quick = jasmine.createSpyObj<GameQuickEntryStore>('quick', [
      'save',
      'load',
      'remember',
    ]);
    quick.save.and.resolveTo(saved);
    quick.load.and.resolveTo(saved);
    notify = jasmine.createSpy('show');
    authenticated = signal(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: GameQuickEntryStore, useValue: quick },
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
    // Sem montar o componente real no body durante o teste.
    TestBed.inject(EntryLogSheetHostRegistry).register();
  });

  it('saves the chosen status with one tap and keeps it when the sheet is dismissed', async () => {
    const sheet = TestBed.inject(EntryLogSheet);
    const store = TestBed.inject(EntryLogSheetStore);
    const result = sheet.open(game, { status: 'completed' });
    expect(store.session()?.statusSave).toBe('saving');
    await Promise.resolve();
    await Promise.resolve();
    expect(quick.save).toHaveBeenCalledOnceWith(game as any, null, 'completed');
    expect(store.session()?.entry).toEqual(saved);
    sheet.close();
    await expectAsync(result).toBeResolvedTo({
      entry: saved,
      detailsSaved: false,
      rating: null,
    });
    // Fechar não grava nada nem desfaz o status.
    expect(quick.save).toHaveBeenCalledTimes(1);
  });

  it('uses a known entry without reading it again', async () => {
    const sheet = TestBed.inject(EntryLogSheet);
    const store = TestBed.inject(EntryLogSheetStore);
    void sheet.open(game, { entry: saved });
    expect(store.session()?.entryState).toBe('ready');
    expect(quick.load).not.toHaveBeenCalled();
    expect(quick.save).not.toHaveBeenCalled();
  });

  it('reports a failed status save and retries it', async () => {
    quick.save.and.rejectWith(new Error('offline'));
    const sheet = TestBed.inject(EntryLogSheet);
    const store = TestBed.inject(EntryLogSheetStore);
    void sheet.open(game, { status: 'playing' });
    await new Promise((done) => setTimeout(done));
    expect(store.session()?.statusSave).toBe('error');
    quick.save.and.resolveTo({ ...saved, status: 'playing' });
    store.retryStatus();
    await new Promise((done) => setTimeout(done));
    expect(store.session()?.statusSave).toBe('idle');
    expect(store.session()?.entry?.status).toBe('playing');
  });

  it('resolves the previous opening when another game is opened', async () => {
    const sheet = TestBed.inject(EntryLogSheet);
    const first = sheet.open(game, { entry: saved });
    void sheet.open({ $id: 'g2', name: 'Hades' }, { entry: null });
    await expectAsync(first).toBeResolved();
    expect(TestBed.inject(EntryLogSheetStore).session()?.game.$id).toBe('g2');
  });

  it('records saved details and refreshes the quick status cache', async () => {
    const sheet = TestBed.inject(EntryLogSheet);
    const store = TestBed.inject(EntryLogSheetStore);
    const result = sheet.open(game, { entry: saved });
    const detailed = { ...saved, replays: 1 } as ZEntryRow;
    store.recordSaved({ entry: detailed, note: null, rating: 3, detailsSaved: true });
    sheet.close();
    await expectAsync(result).toBeResolvedTo({
      entry: detailed,
      detailsSaved: true,
      rating: 3,
    });
    expect(quick.remember).toHaveBeenCalledWith(detailed);
  });

  it('asks visitors to sign in instead of opening', async () => {
    authenticated.set(false);
    const sheet = TestBed.inject(EntryLogSheet);
    await expectAsync(sheet.open(game, { status: 'completed' })).toBeResolvedTo({
      entry: null,
      detailsSaved: false,
      rating: null,
    });
    expect(quick.save).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalled();
    expect(sheet.isOpen()).toBeFalse();
  });
});
