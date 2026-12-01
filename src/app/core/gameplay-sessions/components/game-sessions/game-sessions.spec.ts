import {
  Component,
  input,
  model,
  output,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../../auth/auth.store';
import { GameplaySessionsRepository } from '../../gameplay-sessions.repository';
import { GameplaySession } from '../../gameplay-sessions.types';
import { CreateSessionModalComponent } from '../create-session-modal/create-session-modal';
import { GameSessionsComponent } from './game-sessions';

/** O modal real tem dependências e testes próprios. */
@Component({ selector: 'app-create-session-modal', standalone: true, template: '' })
class CreateSessionModalStub {
  isOpen = model(false);
  presetGame = input<unknown>(null);
  created = output<unknown>();
}

describe('GameSessionsComponent', () => {
  let getPublicUpcomingSessions: jasmine.Spy;
  const authenticated = signal(false);

  const session = (id: string, title: string): GameplaySession => ({
    $id: id,
    hostProfileId: 'host',
    gameId: 'game-1',
    gameName: 'Hades',
    title,
    scheduledAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    privacy: 'public',
    maxPlayers: 4,
    confirmedCount: 1,
    status: 'scheduled',
    host: { $id: 'host', gamertag: 'Melinoe' },
    $createdAt: new Date().toISOString(),
  });

  function setup(platform: 'browser' | 'server' = 'browser') {
    getPublicUpcomingSessions = jasmine.createSpy('getPublicUpcomingSessions');
    TestBed.configureTestingModule({
      imports: [GameSessionsComponent],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: platform },
        {
          provide: GameplaySessionsRepository,
          useValue: { getPublicUpcomingSessions },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: authenticated },
        },
      ],
    }).overrideComponent(GameSessionsComponent, {
      remove: { imports: [CreateSessionModalComponent] },
      add: { imports: [CreateSessionModalStub] },
    });
  }

  async function render() {
    const fixture = TestBed.createComponent(GameSessionsComponent);
    fixture.componentRef.setInput('gameId', 'game-1');
    fixture.componentRef.setInput('gameName', 'Hades');
    fixture.componentRef.setInput('gameCoverUrl', 'hades.png');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('lista as próximas Jogatinas públicas do jogo com link para cada uma', async () => {
    authenticated.set(false);
    setup();
    getPublicUpcomingSessions.and.resolveTo({
      rows: [session('s1', 'Noite no Tártaro'), session('s2', 'Speedrun')],
      total: 2,
      hasMore: false,
    });

    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(getPublicUpcomingSessions).toHaveBeenCalledOnceWith({
      gameId: 'game-1',
      page: 1,
      limit: 5,
    });
    const links = [...element.querySelectorAll('a[href^="/jogatina/"]')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/jogatina/s1',
      '/jogatina/s2',
    ]);
    expect(element.textContent).toContain('Noite no Tártaro');
    expect(element.textContent).toContain('Entre para criar');
  });

  it('mostra estado vazio e o atalho de criar já com o jogo', async () => {
    authenticated.set(true);
    setup();
    getPublicUpcomingSessions.and.resolveTo({ rows: [], total: 0, hasMore: false });

    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain(
      'Nenhuma Jogatina pública marcada para este jogo.',
    );
    expect(fixture.componentInstance.presetGame()).toEqual(
      jasmine.objectContaining({ id: 'game-1', label: 'Hades', imageUrl: 'hades.png' }),
    );
    const createButton = [...element.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Criar Jogatina'),
    )!;
    createButton.click();
    expect(fixture.componentInstance.isCreateOpen()).toBeTrue();
  });

  it('não busca nada durante a renderização no servidor', async () => {
    authenticated.set(false);
    setup('server');
    await render();
    expect(getPublicUpcomingSessions).not.toHaveBeenCalled();
  });
});
