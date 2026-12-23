import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { ClubVoting } from './club-voting';
import { SocialApi } from '../../shared/infra/social-api';
import { AuthStore } from '../auth/auth.store';
import { GameService } from '../games/games.service';
import { SeoService } from '../system/seo/seo.service';
import { GameClubPage } from './game-club';
import { GameClubStore } from './game-club.store';
import { ClubGame, GameClub } from './game-club.types';

const flush = () => new Promise((resolve) => setTimeout(resolve));
const game: ClubGame = {
  $id: 'g1',
  name: 'Celeste',
  slug: 'celeste',
  coverUrl: null,
  heroUrl: null,
  releaseYear: '2018',
  developer: null,
  genre: null,
};
const club: GameClub = {
  cycle: '2026-12',
  startsAt: '2026-12-01T03:00:00Z',
  endsAt: '2027-01-01T03:00:00Z',
  game: null,
  members: [],
  joined: false,
  poll: {
    targetCycle: '2027-01',
    opensAt: '2026-12-15T03:00:00Z',
    closesAt: '2026-12-29T03:00:00Z',
    status: 'open',
    winner: null,
    myVoteGameId: null,
    suggestions: [
      {
        game,
        suggestedAt: '2026-12-17T03:00:00Z',
        suggestedBy: null,
        votes: 0,
      },
    ],
  },
};

describe('Clube do Jogo', () => {
  const profile = signal<{ $id: string; gamertag: string } | null>(null);
  const sessionVersion = signal(0);
  const ana = { $id: 'a', gamertag: 'Ana' };
  let request: jasmine.Spy;
  let requestPublic: jasmine.Spy;
  let searchGame: jasmine.Spy;

  function setup(voting = true, server = false) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: { voting } } },
        },
        { provide: PLATFORM_ID, useValue: server ? 'server' : 'browser' },
        {
          provide: AuthStore,
          useValue: {
            user: profile,
            profile,
            isAuthenticated: () => !!profile(),
            sessionVersion,
            ready: Promise.resolve(),
          },
        },
        { provide: SocialApi, useValue: { request, requestPublic } },
        { provide: GameService, useValue: { searchGame } },
        {
          provide: SeoService,
          useValue: { apply: jasmine.createSpy('apply') },
        },
        GameClubStore,
      ],
    });
  }

  beforeEach(() => {
    sessionVersion.set(0);
    profile.set(ana);
    request = jasmine.createSpy('request').and.resolveTo(club);
    requestPublic = jasmine.createSpy('requestPublic').and.resolveTo(club);
    searchGame = jasmine
      .createSpy('searchGame')
      .and.resolveTo({ rows: [game] });
  });

  it('mantém leitura pública no SSR, mesmo quando há um perfil no contexto de teste', async () => {
    setup(false, true);
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    expect(requestPublic).toHaveBeenCalledOnceWith('game-club');
    expect(await store.update({ kind: 'join' })).toBeFalse();
    expect(request).not.toHaveBeenCalled();
  });

  it('permite consultar a votação sem jogo inaugural e oferece login para votar', async () => {
    profile.set(null);
    setup();
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('app-club-voting h2')?.textContent).toContain(
      'O que vamos jogar em janeiro?',
    );
    expect(el.textContent).toContain('28 de dezembro');
    expect(el.querySelector('a[href="/entrar?clube=votacao"]')).toBeTruthy();
    expect(el.querySelector('a[href="/jogo/celeste"]')).toBeTruthy();
    expect(el.querySelector('button[aria-pressed]')).toBeNull();
    expect(el.textContent).not.toContain('@null');
  });

  async function renderMonth(data: GameClub) {
    setup(false);
    request.and.resolveTo(data);
    requestPublic.and.resolveTo(data);
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('app-club-month') as HTMLElement;
  }

  it('convida visitantes a escolher o primeiro jogo antes da estreia', async () => {
    profile.set(null);
    const el = await renderMonth(club);
    expect(el.textContent).toContain('Estreia em 1º de janeiro');
    expect(el.textContent).toContain('28 de dezembro');
    expect(el.querySelector('a[href="/clube-do-jogo/votacao"]')).toBeTruthy();
    expect(el.querySelector('a[href*="/entrar"]')).toBeNull();
    expect(el.querySelector('#club-members')).toBeNull();
    expect(el.querySelector('ui-game-card')).toBeNull();
  });

  it('anuncia o vencedor sem abrir a participação antes da virada', async () => {
    const winner = { ...game, coverUrl: '/covers/celeste.webp' };
    const el = await renderMonth({
      ...club,
      poll: { ...club.poll, status: 'closed', winner },
    });
    expect(
      el.querySelector('a[href="/jogo/celeste"] ui-game-card img')?.getAttribute('src'),
    ).toBe(winner.coverUrl);
    expect(el.querySelector('h2')?.textContent).toContain('Celeste');
    expect(el.textContent).toContain('Ver resultado');
    expect(el.textContent).not.toContain('Participar do desafio');
    expect(el.textContent).not.toContain('Vote até');
  });

  it('não anuncia uma estreia sem vencedor no fim da votação', async () => {
    const el = await renderMonth({
      ...club,
      poll: { ...club.poll, status: 'closed', suggestions: [] },
    });
    expect(el.textContent).toContain('Não houve sugestões para janeiro');
    expect(el.textContent).not.toContain('Estreia');
    expect(el.querySelector('ui-game-card')).toBeNull();
  });

  it('mostra a capa do próximo jogo no resultado sem substituir o atual', async () => {
    const winner = { ...game, coverUrl: '/covers/celeste.webp' };
    const el = await renderMonth({
      ...club,
      game: { ...game, $id: 'g2', name: 'Hades', slug: 'hades' },
      poll: { ...club.poll, status: 'closed', winner },
    });
    const result = el.querySelector('a[href="/clube-do-jogo/votacao"]');
    expect(result?.querySelector('img')?.getAttribute('src')).toBe(winner.coverUrl);
    expect(result?.textContent).toContain('Celeste');
    expect(el.querySelector('h2')?.textContent).toContain('Hades');
  });

  it('não repete a estreia em meses futuros sem jogo', async () => {
    const el = await renderMonth({
      ...club,
      cycle: '2027-01',
      startsAt: '2027-01-01T03:00:00Z',
      endsAt: '2027-02-01T03:00:00Z',
      poll: {
        ...club.poll,
        targetCycle: '2027-02',
        status: 'upcoming',
        opensAt: '2027-01-15T03:00:00Z',
        closesAt: '2027-01-29T03:00:00Z',
        suggestions: [],
      },
    });
    expect(el.textContent).toContain('Ainda não há jogo para janeiro');
    expect(el.textContent).toContain('15 de janeiro');
    expect(el.textContent).not.toContain('Estreia');
  });

  it('prioriza o desafio ativo mesmo com o quadro vazio', async () => {
    const el = await renderMonth({ ...club, game });
    expect(el.textContent).toContain('Participar do desafio');
    expect(el.querySelector('#club-members')).toBeTruthy();
    expect(el.querySelector('#club-preview-title')).toBeNull();
  });

  it('mostra o vencedor após o fechamento e não mantém ações de votação', async () => {
    setup();
    request.and.resolveTo({
      ...club,
      poll: { ...club.poll, status: 'closed', winner: game },
    });
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Resultado de janeiro');
    expect(el.textContent).toContain('Jogo escolhido');
    expect(el.querySelector('button[aria-pressed]')).toBeNull();
    expect(el.textContent).not.toContain('Sugerir jogo');
  });

  it('envia voto e retirada explícitos, relendo o resultado após cada 204', async () => {
    setup();
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const button = () =>
      fixture.nativeElement.querySelector(
        'button[aria-pressed]',
      ) as HTMLButtonElement;
    request.and.returnValues(
      Promise.resolve(),
      Promise.resolve({
        ...club,
        poll: { ...club.poll, myVoteGameId: game.$id },
      }),
      Promise.resolve(),
      Promise.resolve(club),
    );
    button().click();
    button().click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(request.calls.allArgs().map((args) => args[1])).toEqual([
      'GET',
      'PUT',
      'GET',
    ]);
    expect(request.calls.argsFor(1).slice(0, 3)).toEqual([
      'game-club/2026-12/vote',
      'PUT',
      { gameId: 'g1' },
    ]);
    button().click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(request.calls.argsFor(3).slice(0, 3)).toEqual([
      'game-club/2026-12/vote',
      'DELETE',
      undefined,
    ]);
  });

  it('invalida a escrita antiga quando a sessão muda de A para B e de volta para A', async () => {
    setup();
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    let done!: () => void;
    request.and.returnValue(new Promise<void>((resolve) => (done = resolve)));
    const pending = store.update({ kind: 'suggest', gameId: 'g2' });
    const [url, method, body, current] = request.calls.mostRecent().args;
    expect([url, method, body]).toEqual([
      'game-club/2026-12/suggestions/g2',
      'PUT',
      undefined,
    ]);
    expect(current()).toBeTrue();
    request.and.resolveTo(club);
    profile.set({ $id: 'b', gamertag: 'Bia' });
    TestBed.tick();
    await flush();
    profile.set(ana);
    TestBed.tick();
    await flush();
    expect(current()).toBeFalse();
    done();
    expect(await pending).toBeFalse();
    expect(store.notice()).toBe('');
    expect(store.pending()).toBeNull();
    expect(request.calls.count()).toBe(4);
  });

  it('recarrega um ciclo vencido sem repetir a adesão no mês novo', async () => {
    setup();
    request.and.resolveTo({ ...club, game });
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    request.and.callFake((_path: string, method: string) =>
      method === 'GET'
        ? Promise.resolve({ ...club, cycle: '2027-01' })
        : Promise.reject({ status: 409 }),
    );
    await store.update({ kind: 'join' });
    expect(request.calls.argsFor(1).slice(0, 2)).toEqual([
      'game-club/2026-12/membership',
      'PUT',
    ]);
    expect(request.calls.count()).toBe(3);
    expect(store.club()?.cycle).toBe('2027-01');
    expect(store.club()?.joined).toBeFalse();
    expect(store.error()).toContain('Confira o mês e o jogo');
  });

  it('oferece nova tentativa se a API antiga ainda não tem a rota', async () => {
    setup();
    request.and.rejectWith({ status: 404, message: 'rota interna' });
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('ainda não está disponível');
    expect(el.textContent).not.toContain('rota interna');
    request.and.resolveTo(club);
    el.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('Celeste');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('libera a ação após falha e mantém o estado confirmado', async () => {
    setup();
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    request.and.rejectWith({ status: 403, message: 'detalhe interno' });
    expect(await store.update({ kind: 'vote', gameId: 'g1' })).toBeFalse();
    expect(store.pending()).toBeNull();
    expect(store.club()?.poll.myVoteGameId).toBeNull();
    expect(store.error()).toContain('sessão');
    expect(store.error()).not.toContain('detalhe interno');
  });

  it('não substitui o voto da sessão nova com um GET antigo da mesma conta', async () => {
    setup();
    let done!: (result: GameClub) => void;
    request.and.returnValue(
      new Promise<GameClub>((resolve) => (done = resolve)),
    );
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    request.and.resolveTo({
      ...club,
      poll: { ...club.poll, myVoteGameId: 'g1' },
    });
    sessionVersion.update((version) => version + 1);
    TestBed.tick();
    await flush();
    done(club);
    await flush();
    expect(store.club()?.poll.myVoteGameId).toBe('g1');
  });

  it('filtra o jogo do mês e aponta uma sugestão repetida sem nova escrita', async () => {
    setup();
    const current = { ...game, $id: 'game2', name: 'Hades', slug: 'hades' };
    request.and.resolveTo({ ...club, game: current });
    searchGame.and.resolveTo({ rows: [current, game] });
    const fixture = TestBed.createComponent(GameClubPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const voting: ClubVoting = fixture.debugElement.query(
      By.directive(ClubVoting),
    ).componentInstance;
    const options = await voting.search('cel');
    expect(options.map((item) => item.id)).toEqual(['g1']);
    expect(options[0].description).toContain('Na fila');
    voting.selection.set(options);
    await voting.submit();
    fixture.detectChanges();
    expect(request.calls.count()).toBe(1);
    expect(document.activeElement?.id).toBe('club-vote-g1');
  });

  it('permite participar e sair, mesmo após o fechamento da votação', async () => {
    setup(false);
    const closed = {
      ...club,
      game,
      poll: { ...club.poll, status: 'closed' as const, winner: game },
    };
    request.and.returnValues(
      Promise.resolve(closed),
      Promise.resolve(),
      Promise.resolve({ ...closed, joined: true }),
      Promise.resolve(),
      Promise.resolve(closed),
    );
    const store = TestBed.inject(GameClubStore);
    TestBed.tick();
    await flush();
    await store.update({ kind: 'join' });
    expect(store.club()?.joined).toBeTrue();
    await store.update({ kind: 'leave' });
    expect(store.club()?.joined).toBeFalse();
    expect(request.calls.argsFor(3).slice(0, 2)).toEqual([
      'game-club/2026-12/membership',
      'DELETE',
    ]);
  });
});
