import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { QuickLogDialog } from '../../../zEntries/quick-log/quick-log-dialog.service';
import { PROFILE_ROUTES } from '../../profile.routes';
import { ProfileDiaryPage } from './diary';

describe('ProfileDiaryPage', () => {
  const rows = [
    {
      $id: 'r1',
      gameId: 'g1',
      status: 'completed',
      kind: 'completed',
      date: '2026-05-10',
      dateSource: 'finished',
      monthKey: '2026-05',
      startedAt: null,
      finishedAt: '2026-05-10',
      replays: 2,
      playtimeMinutes: 600,
      completionType: null,
      playedPlatformId: 'ps5',
      playedPlatform: null,
      platformName: 'PlayStation 5',
      rating: 4.5,
      game: { $id: 'g1', name: 'Celeste', slug: 'celeste', releaseYear: '2018', coverUrl: null },
    },
  ];

  async function render(viewerFingerprint: string | null) {
    const getOwnNotes = jasmine
      .createSpy('getOwnNotes')
      .and.resolveTo({ g1: 'Anotação secreta' });
    const open = jasmine.createSpy('open');
    TestBed.configureTestingModule({
      imports: [ProfileDiaryPage],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: ProfileStore,
          useValue: {
            current: signal({ $id: 'p1', fingerprint: 'owner', gamertag: 'ana' }),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            profile: signal(viewerFingerprint ? { fingerprint: viewerFingerprint } : null),
          },
        },
        {
          provide: ZEntryService,
          useValue: { getDiary: async () => ({ rows, total: 1 }), getOwnNotes },
        },
        { provide: QuickLogDialog, useValue: { open } },
      ],
    });
    const fixture = TestBed.createComponent(ProfileDiaryPage);
    fixture.detectChanges();
    for (let i = 0; i < 3; i++) {
      await new Promise((done) => setTimeout(done));
      fixture.detectChanges();
    }
    return { element: fixture.nativeElement as HTMLElement, getOwnNotes, open };
  }

  it('shows the monthly timeline with date, rating and platform', async () => {
    const { element } = await render('visitor');
    const text = element.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Maio de 2026');
    expect(text).toContain('Celeste');
    expect(text).toContain('Zerou');
    expect(text).toContain('4,5');
    expect(text).toContain('PlayStation 5');
    expect(text).toContain('rejogado 2 vezes');
    expect(element.querySelector('time')?.getAttribute('datetime')).toBe('2026-05-10');
  });

  it('never shows or requests the personal note on another profile', async () => {
    const { element, getOwnNotes } = await render('visitor');
    expect(getOwnNotes).not.toHaveBeenCalled();
    expect(element.textContent).not.toContain('Anotação secreta');
    expect(element.textContent).not.toContain('Registrar jogo');
  });

  it('shows the owner their own note and the register action', async () => {
    const { element, open } = await render('owner');
    expect(element.textContent).toContain('Anotação secreta');
    const button = Array.from(element.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Registrar jogo'),
    )!;
    button.click();
    expect(open).toHaveBeenCalled();
  });

  it('is reachable at its own URL inside the profile', () => {
    const children = (PROFILE_ROUTES.find((route) => route.path === 'player/:gamertag') as any)
      .children.map((child: { path: string }) => child.path);
    expect(children).toContain('diario');
    // Aba acrescentada sem remover as existentes.
    expect(children).toEqual(jasmine.arrayContaining(['', 'listas', 'conexoes']));
  });
});
