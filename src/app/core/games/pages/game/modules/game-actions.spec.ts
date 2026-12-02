import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../../auth/auth.store';
import { ListsController } from '../../../../lists/lists.controller';
import { GameController } from '../../../game.controller';
import { UiGameActions } from './game-actions';

describe('List picker on a game page', () => {
  it('shows previews for owned lists and saves the selected list', async () => {
    const custom = { $id: 'a', title: 'Favoritos', ownerFingerprint: 'owner', coverImageUrls: ['/custom.png'] };
    const recent = {
      $id: 'b', title: 'Jogando', ownerFingerprint: 'owner',
      parsedLatestAdditions: [{ gameName: 'Outro jogo', gameCoverUrl: '/recent.png' }],
    };
    const empty = { $id: 'c', title: 'Vazia', ownerFingerprint: 'owner' };
    const other = { $id: 'd', title: 'Outra pessoa', ownerFingerprint: 'other' };
    const lists = {
      lists: signal([custom, recent, empty, other]),
      loading: signal(false),
      error: signal(undefined),
      hasMore: signal(false),
      loadLists: jasmine.createSpy('loadLists').and.resolveTo(undefined),
      addItem: jasmine.createSpy('addItem').and.resolveTo({ updatedList: recent }),
    };
    TestBed.configureTestingModule({
      imports: [UiGameActions],
      providers: [
        { provide: AuthStore, useValue: { profile: signal({ fingerprint: 'owner' }) } },
        { provide: ListsController, useValue: lists },
        {
          provide: GameController,
          useValue: {
            zEntry: signal(null), isUpcoming: () => false,
            updatingNotifications: signal(false), notificationsEnabled: signal(false),
          },
        },
      ],
    });
    const game = { $id: 'game', name: 'Hollow Knight' };
    const fixture = TestBed.createComponent(UiGameActions);
    fixture.componentRef.setInput('game', game);
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Adicionar a uma lista"]')!.click();
    fixture.detectChanges();
    const dialog = host.querySelector('dialog')!;
    const confirm = dialog.querySelector<HTMLButtonElement>('footer .ui-primary-btn')!;
    expect(dialog.open).toBeTrue();
    expect(confirm.disabled).toBeTrue();
    expect(lists.loadLists).toHaveBeenCalledOnceWith({ ownerFingerprint: 'owner', loadMore: false });
    expect(Array.from(dialog.querySelectorAll('img'), (img) => img.getAttribute('src')))
      .toEqual(['/custom.png', '/recent.png']);
    expect(dialog.querySelectorAll('fieldset label').length).toBe(3);
    expect(dialog.querySelector('header')?.classList.contains('border-b')).toBeFalse();
    expect(dialog.querySelector('footer')?.classList.contains('border-t')).toBeFalse();

    dialog.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    fixture.detectChanges();
    confirm.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(lists.addItem).toHaveBeenCalledOnceWith({ list: recent, game });
    expect(dialog.open).toBeFalse();
  });
});
