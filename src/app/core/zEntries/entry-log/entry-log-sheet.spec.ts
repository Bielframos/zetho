import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../auth/auth.store';
import { RatingsService } from '../../ratings/ratings.service';
import { NotificationStore } from '../../system/notifications/notification.store';
import { GameQuickEntryStore } from '../../../shared/ui/game-card/game-quick-entry.store';
import { PlatformsRepository } from '../platforms.repository';
import { ZEntryService } from '../zEntries.service';
import { ZEntryRow } from '../zEntries.types';
import { UiEntryLogSheet } from './entry-log-sheet';
import { EntryLogSheetHostRegistry } from './entry-log-sheet.host';
import { EntryLogSheetStore } from './entry-log-sheet.store';

describe('UiEntryLogSheet', () => {
  const entry = {
    $id: 'r1',
    gameId: 'g1',
    ownerFingerprint: 'f1',
    status: 'completed',
  } as ZEntryRow;

  function setup() {
    TestBed.configureTestingModule({
      imports: [UiEntryLogSheet],
      providers: [
        { provide: AuthStore, useValue: { profile: signal({ fingerprint: 'f1' }) } },
        { provide: NotificationStore, useValue: { show: () => '' } },
        {
          provide: GameQuickEntryStore,
          useValue: { remember: () => undefined, load: async () => entry },
        },
        {
          provide: ZEntryService,
          useValue: { getOwnNotes: async () => ({}), saveDetails: jasmine.createSpy() },
        },
        { provide: RatingsService, useValue: { getMyRating: async () => null } },
        { provide: PlatformsRepository, useValue: { list: async () => [] } },
      ],
    });
    const fixture = TestBed.createComponent(UiEntryLogSheet);
    fixture.detectChanges();
    return {
      fixture,
      store: TestBed.inject(EntryLogSheetStore),
      dialog: fixture.nativeElement.querySelector('dialog') as HTMLDialogElement,
    };
  }

  it('registers itself so the service does not mount a second copy', () => {
    setup();
    expect(TestBed.inject(EntryLogSheetHostRegistry).registered).toBeTrue();
  });

  it('opens as a labelled modal with the game and closes with one tap without writing', async () => {
    const { fixture, store, dialog } = setup();
    const result = store.open({ $id: 'g1', name: 'Hollow Knight' }, { entry });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(dialog.getAttribute('aria-labelledby')).toBe('entry-log-sheet-title');
    expect(dialog.querySelector('#entry-log-sheet-title')?.textContent).toContain(
      'Hollow Knight',
    );
    expect(dialog.querySelector('header')?.textContent).not.toContain('Seu registro');
    expect(dialog.textContent).toContain('Zerado');
    const later = Array.from(dialog.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Agora não'),
    )!;
    later.click();
    fixture.detectChanges();
    await expectAsync(result).toBeResolvedTo({
      entry,
      detailsSaved: false,
      rating: null,
    });
    expect(store.session()).toBeNull();
    expect(TestBed.inject(ZEntryService).saveDetails).not.toHaveBeenCalled();
  });

  it('closes on Escape (dialog cancel) keeping the status', async () => {
    const { fixture, store, dialog } = setup();
    const result = store.open({ $id: 'g1', name: 'Hollow Knight' }, { entry });
    fixture.detectChanges();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    await expectAsync(result).toBeResolvedTo(
      jasmine.objectContaining({ entry, detailsSaved: false }),
    );
  });
});
