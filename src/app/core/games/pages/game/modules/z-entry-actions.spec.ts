import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameController } from '../../../game.controller';
import { EntryLogSheet } from '../../../../zEntries/entry-log/entry-log-sheet.service';
import { UiZEntryActions } from './z-entry-actions';

describe('UiZEntryActions sheet after a status tap', () => {
  const game = { $id: 'g1', name: 'Hades' };
  let zEntry: ReturnType<typeof signal<any>>;
  let handleEntry: jasmine.Spy;
  let open: jasmine.Spy;
  let succeed: boolean;

  function setup(initialStatus: string | null) {
    zEntry = signal(
      initialStatus
        ? { gameId: 'g1', ownerFingerprint: 'f1', status: initialStatus }
        : null,
    );
    succeed = true;
    handleEntry = jasmine
      .createSpy('handleEntry')
      .and.callFake(async ({ value }: { value: string }) => {
        if (!succeed) return;
        const current = zEntry();
        zEntry.set({
          gameId: 'g1',
          ownerFingerprint: 'f1',
          ...current,
          status: current?.status === value ? null : value,
        });
      });
    open = jasmine
      .createSpy('open')
      .and.resolveTo({ entry: null, detailsSaved: false, rating: null });
    TestBed.configureTestingModule({
      imports: [UiZEntryActions],
      providers: [
        {
          provide: GameController,
          useValue: {
            game: signal(game),
            zEntry,
            handleEntry,
            refreshGameRating: jasmine.createSpy(),
          },
        },
        { provide: EntryLogSheet, useValue: { open } },
      ],
    });
    return TestBed.createComponent(UiZEntryActions).componentInstance;
  }

  const settle = () => new Promise((done) => setTimeout(done));

  it('saves the status first and then offers the sheet', async () => {
    const actions = setup('backlog');
    actions.onStatusAction('completed');
    expect(handleEntry).toHaveBeenCalledOnceWith({
      action: 'updateStatus',
      value: 'completed',
    });
    await settle();
    expect(open).toHaveBeenCalledOnceWith(game, {
      entry: jasmine.objectContaining({ status: 'completed' }),
    });
  });

  it('does not open the sheet when the tap clears the status', async () => {
    const actions = setup('completed');
    actions.onStatusAction('completed');
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it('does not open the sheet for "Biblioteca" or when the save fails', async () => {
    const actions = setup(null);
    actions.onStatusAction('backlog');
    await settle();
    expect(open).not.toHaveBeenCalled();
    actions.isCoolingDown = false;
    succeed = false;
    actions.onStatusAction('playing');
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it('merges saved diary details back without changing the page status', async () => {
    const actions = setup('playing');
    open.and.resolveTo({
      entry: { gameId: 'g1', ownerFingerprint: 'f1', status: 'playing', replays: 2 },
      detailsSaved: true,
      rating: null,
    });
    actions.onStatusAction('dropped');
    await settle();
    await settle();
    expect(zEntry()).toEqual(
      jasmine.objectContaining({ status: 'dropped', replays: 2 }),
    );
  });
});
