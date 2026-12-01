import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { AuthStore } from '../../../auth/auth.store';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { AchievementsService, BadgeShowcaseStore } from '../../achievements.service';
import { BadgeCatalogItem } from '../../achievements.types';
import { ProfileAchievementsPage } from './achievements';

const badge = (
  id: string,
  unlocked: boolean,
  extra: Partial<BadgeCatalogItem> = {},
): BadgeCatalogItem => ({
  id,
  name: id,
  description: `Descrição ${id}`,
  threshold: 3,
  rewardZCoins: 20,
  progress: unlocked ? 3 : 1,
  unlockedAt: unlocked ? '2026-10-01T00:00:00.000Z' : null,
  showcased: false,
  number: null,
  ...extra,
});

describe('ProfileAchievementsPage', () => {
  const setup = async (options: {
    viewerProfileId: string | null;
    catalog: BadgeCatalogItem[];
    showcase?: string[];
  }) => {
    const service = {
      getCatalog: jasmine.createSpy('getCatalog').and.resolveTo(options.catalog),
      getShowcase: jasmine.createSpy('getShowcase').and.resolveTo(
        (options.showcase ?? []).map((id) => ({
          id,
          name: id,
          description: '',
          unlockedAt: null,
          number: null,
        })),
      ),
    };
    const showcaseStore = {
      set: jasmine.createSpy('set'),
      save: jasmine
        .createSpy('save')
        .and.callFake(async (_profileId: string, badges: string[]) =>
          badges.map((id) => ({ id, name: id, description: '', unlockedAt: null, number: null })),
        ),
    };
    const toast = { show: jasmine.createSpy('show') };
    TestBed.configureTestingModule({
      imports: [ProfileAchievementsPage],
      providers: [
        { provide: AchievementsService, useValue: service },
        { provide: BadgeShowcaseStore, useValue: showcaseStore },
        { provide: NotificationStore, useValue: toast },
        {
          provide: ProfileStore,
          useValue: { current: signal({ $id: 'p1', gamertag: 'ana' }) },
        },
        {
          provide: AuthStore,
          useValue: {
            profile: signal(
              options.viewerProfileId ? { $id: options.viewerProfileId } : null,
            ),
            user: signal(options.viewerProfileId ? { $id: 'user' } : null),
          },
        },
        { provide: ProfileLayoutStore, useValue: { sidebarComponent: signal(null) } },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({})) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ProfileAchievementsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, service, showcaseStore, toast };
  };

  const buttons = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));

  it('mostra conquistadas primeiro e o progresso das que faltam', async () => {
    const { fixture } = await setup({
      viewerProfileId: null,
      catalog: [badge('a-conquistar', false), badge('conquistada', true)],
    });
    const root = fixture.nativeElement as HTMLElement;
    const rows = Array.from(root.querySelectorAll('[data-badge]')).map((row) =>
      row.getAttribute('data-badge'),
    );

    expect(rows).toEqual(['conquistada', 'a-conquistar']);
    expect(root.textContent).toContain('1 de 2 insígnias conquistadas');
    expect(root.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('1');
    // Visitante não edita a vitrine.
    expect(buttons(root).length).toBe(0);
  });

  it('o dono põe uma insígnia na vitrine e respeita o limite de quatro', async () => {
    const { fixture, showcaseStore } = await setup({
      viewerProfileId: 'p1',
      catalog: [
        badge('a', true),
        badge('b', true),
        badge('c', true),
        badge('d', true),
        badge('e', true),
        badge('trancada', false),
      ],
      showcase: ['a', 'b', 'c'],
    });
    const root = fixture.nativeElement as HTMLElement;

    // Só as conquistadas têm botão.
    expect(buttons(root).length).toBe(5);

    const addD = buttons(root).find((b) =>
      b.closest('[data-badge="d"]'),
    )!;
    addD.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(showcaseStore.save).toHaveBeenCalledWith('p1', ['a', 'b', 'c', 'd']);
    const addE = buttons(root).find((b) => b.closest('[data-badge="e"]'))!;
    expect(addE.disabled).toBeTrue();
  });

  it('desfaz a mudança se a gravação falhar', async () => {
    const { fixture, showcaseStore, toast } = await setup({
      viewerProfileId: 'p1',
      catalog: [badge('a', true)],
      showcase: [],
    });
    showcaseStore.save.and.rejectWith(new Error('falhou'));
    const root = fixture.nativeElement as HTMLElement;

    buttons(root)[0].click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(buttons(root)[0].getAttribute('aria-pressed')).toBe('false');
    expect(toast.show).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'error' }),
    );
  });
});
