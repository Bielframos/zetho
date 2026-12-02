import { NgTemplateOutlet } from '@angular/common';
import { Component, Input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ListController } from '../../../lists/list.controller';
import { ListsController } from '../../../lists/lists.controller';
import { GameService } from '../../../games/games.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import {
  DashboardService,
  ListSocialState,
} from '../../../dashboard/dashboard.service';
import { UiLoading } from '../../../../shared/ui/loading';
import { ListPage } from './list';
import { ListAddGame } from './modules/list-add-game';

@Component({
  selector: 'app-report-action',
  standalone: true,
  template: '<span data-testid="report-list"></span>',
})
class MockReportAction {
  @Input() targetType = '';
  @Input() targetId = '';
  @Input() subject = '';
  @Input() variant = '';
  @Input() buttonClass = '';
}

@Component({
  selector: 'ui-draggable-list',
  standalone: true,
  template: '',
})
class MockUiDraggableList {
  @Input() itsMe = false;
}

@Component({
  selector: 'app-list-menu',
  standalone: true,
  template: '<div data-testid="list-menu"></div>',
})
class MockAppListMenu {}

@Component({
  selector: 'ui-share-modal',
  standalone: true,
  template: '',
})
class MockUiShareModal {
  @Input() data: any;
  open = jasmine.createSpy('open');
}

describe('ListPage', () => {
  let fixture: ComponentFixture<ListPage>;
  let component: ListPage;
  let authProfile: ReturnType<typeof signal<any>>;
  let profileCurrent: ReturnType<typeof signal<any>>;
  let listData: ReturnType<typeof signal<any>>;
  let listControllerMock: any;
  let searchGame: jasmine.Spy;
  let addItem: jasmine.Spy;
  let dashboardServiceSpy: {
    toggleListLike: jasmine.Spy;
    toggleListSave: jasmine.Spy;
    getListSocialState: jasmine.Spy;
  };

  const initialSocialState: ListSocialState = {
    listId: 'list-123',
    likedByMe: false,
    likeCount: 4,
    savedByMe: false,
    saveCount: 2,
  };

  beforeEach(async () => {
    authProfile = signal({ $id: 'viewer-id' });
    profileCurrent = signal({
      $id: 'owner-id',
      gamertag: 'listowner',
      avatarUrl: 'https://example.com/avatar.png',
    });
    listData = signal({
      $id: 'list-123',
      ownerFingerprint: 'owner',
      title: 'Meus RPGs Favoritos',
      description: 'Uma seleção de RPGs clássicos',
      itemCount: 3,
    });

    listControllerMock = {
      list: listData,
      loading: signal(false),
      loadingMore: signal(false),
      error: signal(undefined),
      items: signal([]),
      totalItems: signal(3),
      slug$: new Subject<string>(),
      recordAddedItem: jasmine.createSpy('recordAddedItem'),
    };
    searchGame = jasmine.createSpy('searchGame').and.resolveTo({ rows: [] });
    addItem = jasmine.createSpy('addItem');

    dashboardServiceSpy = {
      toggleListLike: jasmine
        .createSpy('toggleListLike')
        .and.resolveTo({
          ...initialSocialState,
          likedByMe: true,
          likeCount: 5,
        }),
      toggleListSave: jasmine
        .createSpy('toggleListSave')
        .and.resolveTo({
          ...initialSocialState,
          savedByMe: true,
          saveCount: 3,
        }),
      getListSocialState: jasmine
        .createSpy('getListSocialState')
        .and.resolveTo(initialSocialState),
    };

    await TestBed.configureTestingModule({
      imports: [ListPage],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ slug: 'meus-rpgs-favoritos' })),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            profile: authProfile,
            user: signal({ $id: 'viewer-user' }),
            isAuthenticated: signal(true),
            isAdmin: signal(true),
          },
        },
        {
          provide: ProfileStore,
          useValue: {
            current: profileCurrent,
          },
        },
        {
          provide: DashboardService,
          useValue: dashboardServiceSpy,
        },
        {
          provide: ListController,
          useValue: listControllerMock,
        },
        { provide: ListsController, useValue: { addItem } },
        { provide: GameService, useValue: { searchGame } },
        { provide: NotificationStore, useValue: { show: jasmine.createSpy('show') } },
      ],
    })
      .overrideComponent(ListPage, {
        set: {
          imports: [
            NgTemplateOutlet,
            MockUiDraggableList,
            UiLoading,
            ReactiveFormsModule,
            MockAppListMenu,
            ListAddGame,
            MockUiShareModal,
            MockReportAction,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ListPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('renders list title with a semantic h1 element and correct classes', () => {
    fixture.detectChanges();
    const heading = fixture.nativeElement.querySelector('h1');
    expect(heading).toBeTruthy();
    expect(heading.textContent.trim()).toBe('Meus RPGs Favoritos');
    expect(heading.classList.contains('text-2xl')).toBeTrue();
    expect(heading.classList.contains('font-medium')).toBeTrue();
    expect(heading.classList.contains('max-w-xl')).toBeTrue();
    expect(fixture.nativeElement.querySelector('header h3')).toBeNull();
  });

  describe('Item count and social metadata', () => {
    it('always displays the item count even when social state is not available', () => {
      component.socialState.set(null);
      fixture.detectChanges();

      const metaDiv = fixture.nativeElement.querySelector(
        'header .mt-2.flex.items-center',
      );
      expect(metaDiv).toBeTruthy();
      expect(metaDiv.textContent).toContain('3 jogos');
      expect(metaDiv.textContent).not.toContain('curtidas');
      expect(metaDiv.textContent).not.toContain('salvos');
    });

    it('correctly handles pluralization for singular and plural game counts', () => {
      listData.set({ ...listData(), itemCount: 1 });
      component.socialState.set(null);
      fixture.detectChanges();

      let metaDiv = fixture.nativeElement.querySelector(
        'header .mt-2.flex.items-center',
      );
      expect(metaDiv.textContent).toContain('1 jogo');
      expect(metaDiv.textContent).not.toContain('1 jogos');

      listData.set({ ...listData(), itemCount: 0 });
      fixture.detectChanges();
      metaDiv = fixture.nativeElement.querySelector(
        'header .mt-2.flex.items-center',
      );
      expect(metaDiv.textContent).toContain('0 jogos');
    });

    it('displays social counts alongside game count when social state is available', () => {
      component.socialState.set({
        listId: 'list-123',
        likedByMe: false,
        likeCount: 7,
        savedByMe: false,
        saveCount: 12,
      });
      fixture.detectChanges();

      const metaDiv = fixture.nativeElement.querySelector(
        'header .mt-2.flex.items-center',
      );
      expect(metaDiv.textContent).toContain('3 jogos');
      expect(metaDiv.textContent).toContain('7 curtidas');
      expect(metaDiv.textContent).toContain('12 salvos');
    });
  });

  describe('Action buttons', () => {
    it('only offers adding a game in the header of an owned personal list', () => {
      expect(fixture.nativeElement.querySelector('app-list-add-game')).toBeNull();

      authProfile.set({ $id: 'owner-id', fingerprint: 'owner' });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('header app-list-add-game button[aria-label="Adicionar jogo"]')).toBeTruthy();

      listData.set({ ...listData(), ownerType: 'system' });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-list-add-game')).toBeNull();
    });

    it('searches for a game from the list and retains the selection if saving fails', async () => {
      const game = { $id: 'game-1', name: 'Hollow Knight', coverUrl: '/cover.png' };
      const updatedList = { ...listData(), itemCount: 4 };
      const newItem = { $id: 'item-1' };
      searchGame.and.resolveTo({ rows: [game] });
      addItem.and.returnValues(undefined, { updatedList, newItem });

      authProfile.set({ $id: 'owner-id', fingerprint: 'owner' });
      fixture.detectChanges();
      fixture.nativeElement.querySelector('app-list-add-game > button').click();
      fixture.detectChanges();
      const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('app-list-add-game dialog');
      const save: HTMLButtonElement = dialog.querySelector('footer .ui-primary-btn')!;
      expect(dialog.open).toBeTrue();
      expect(save.disabled).toBeTrue();

      const input = dialog.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = 'Hollow';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(searchGame).toHaveBeenCalledWith('Hollow', { pageSize: 8 });
      dialog.querySelector<HTMLButtonElement>('[role="option"]')!.click();
      fixture.detectChanges();

      save.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(addItem).toHaveBeenCalledOnceWith({ list: listData(), game });
      expect(dialog.open).toBeTrue();
      expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Tente novamente');
      expect(listControllerMock.recordAddedItem).not.toHaveBeenCalled();

      save.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(addItem).toHaveBeenCalledTimes(2);
      expect(listControllerMock.recordAddedItem).toHaveBeenCalledOnceWith(updatedList, newItem, game);
      expect(dialog.open).toBeFalse();
    });

    it('configures share button with ui-ghost-btn, touch target classes, and aria-label', () => {
      fixture.detectChanges();
      const shareBtn = fixture.nativeElement.querySelector(
        'button[aria-label="Compartilhar lista"]',
      );
      expect(shareBtn).toBeTruthy();
      expect(shareBtn.classList.contains('ui-ghost-btn')).toBeTrue();
      expect(shareBtn.classList.contains('size-11')).toBeTrue();
      expect(shareBtn.classList.contains('shrink-0')).toBeTrue();
      expect(shareBtn.getAttribute('data-size')).toBe('icon');

      spyOn(component, 'openShare').and.callThrough();
      shareBtn.click();
      expect(component.openShare).toHaveBeenCalled();
      expect(component.shareModal()?.open).toHaveBeenCalled();
    });

    it('configures like button with ui-ghost-btn, touch target classes, aria-pressed, and toggles like', async () => {
      component.socialState.set({
        listId: 'list-123',
        likedByMe: false,
        likeCount: 4,
        savedByMe: false,
        saveCount: 2,
      });
      fixture.detectChanges();

      const likeBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
        'button[aria-label="Curtir lista"]',
      );
      expect(likeBtn).toBeTruthy();
      expect(likeBtn.classList.contains('ui-ghost-btn')).toBeTrue();
      expect(likeBtn.classList.contains('size-11')).toBeTrue();
      expect(likeBtn.classList.contains('shrink-0')).toBeTrue();
      expect(likeBtn.getAttribute('data-size')).toBe('icon');
      expect(likeBtn.getAttribute('aria-pressed')).toBe('false');

      const icon = likeBtn.querySelector('i');
      expect(icon?.classList.contains('ph-heart')).toBeTrue();
      expect(icon?.classList.contains('ph-fill')).toBeFalse();

      likeBtn.click();
      fixture.detectChanges();

      expect(dashboardServiceSpy.toggleListLike).toHaveBeenCalledWith(
        'list-123',
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(likeBtn.getAttribute('aria-label')).toBe(
        'Remover curtida da lista',
      );
      expect(likeBtn.getAttribute('aria-pressed')).toBe('true');
      expect(icon?.classList.contains('ph-fill')).toBeTrue();
      expect(icon?.classList.contains('text-danger')).toBeTrue();
    });

    it('configures save button with ui-ghost-btn, touch target classes, aria-pressed, text-blue-11, and toggles save', async () => {
      component.socialState.set({
        listId: 'list-123',
        likedByMe: false,
        likeCount: 4,
        savedByMe: false,
        saveCount: 2,
      });
      fixture.detectChanges();

      const saveBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
        'button[aria-label="Salvar lista"]',
      );
      expect(saveBtn).toBeTruthy();
      expect(saveBtn.classList.contains('ui-ghost-btn')).toBeTrue();
      expect(saveBtn.classList.contains('size-11')).toBeTrue();
      expect(saveBtn.classList.contains('shrink-0')).toBeTrue();
      expect(saveBtn.getAttribute('data-size')).toBe('icon');
      expect(saveBtn.getAttribute('aria-pressed')).toBe('false');
      expect(saveBtn.classList.contains('text-blue-11')).toBeFalse();

      const icon = saveBtn.querySelector('i');
      expect(icon?.classList.contains('ph-bookmark-simple')).toBeTrue();
      expect(icon?.classList.contains('ph-fill')).toBeFalse();

      saveBtn.click();
      fixture.detectChanges();

      expect(dashboardServiceSpy.toggleListSave).toHaveBeenCalledWith(
        'list-123',
      );
      await fixture.whenStable();
      fixture.detectChanges();

      expect(saveBtn.getAttribute('aria-label')).toBe(
        'Remover lista dos salvos',
      );
      expect(saveBtn.getAttribute('aria-pressed')).toBe('true');
      expect(saveBtn.classList.contains('text-blue-11')).toBeTrue();
      expect(icon?.classList.contains('ph-fill')).toBeTrue();
    });

    it('renders list menu instead of like/save buttons when viewer is list owner (itsMe)', () => {
      authProfile.set({ $id: 'owner-id' });
      fixture.detectChanges();

      expect(component.itsMe()).toBeTrue();
      expect(
        fixture.nativeElement.querySelector(
          'button[aria-label="Curtir lista"]',
        ),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          'button[aria-label="Remover curtida da lista"]',
        ),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          'button[aria-label="Salvar lista"]',
        ),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          'button[aria-label="Remover lista dos salvos"]',
        ),
      ).toBeNull();

      expect(fixture.nativeElement.querySelector('app-list-menu')).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector(
          'button[aria-label="Compartilhar lista"]',
        ),
      ).toBeTruthy();
    });
  });
  it('keeps official publication and editing controls out of the public detail even for admins', () => {
    listData.set({ ...listData(), ownerType: 'system', status: 'published', isPublic: true });
    fixture.detectChanges();
    expect(component.canReview()).toBeFalse();
    expect(component.itsMe()).toBeFalse();
    expect(fixture.nativeElement.querySelector('app-list-publication-controls')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-list-menu')).toBeNull();
  });

});
