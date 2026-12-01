import { TestBed } from '@angular/core/testing';
import { GameplaySessionsService } from '../../gameplay-sessions.service';
import { GameplaySession } from '../../gameplay-sessions.types';
import { SessionEditFormComponent } from './session-edit-form';

describe('SessionEditFormComponent', () => {
  const session: GameplaySession = {
    $id: 'session-1',
    hostProfileId: 'host-1',
    gameId: 'game-1',
    gameName: 'Hades',
    title: 'Noite no Tártaro',
    description: 'Cooperativo',
    scheduledAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    privacy: 'public',
    maxPlayers: 4,
    confirmedCount: 3,
    status: 'scheduled',
    tags: ['PVE'],
    voiceUrl: 'https://discord.gg/abc',
    $createdAt: new Date().toISOString(),
  };
  let updateSession: jasmine.Spy;

  beforeEach(() => {
    updateSession = jasmine.createSpy('updateSession').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [SessionEditFormComponent],
      providers: [
        {
          provide: GameplaySessionsService,
          useValue: { isActionLoading: () => false, updateSession },
        },
      ],
    });
  });

  function create() {
    const fixture = TestBed.createComponent(SessionEditFormComponent);
    fixture.componentRef.setInput('session', session);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('envia só os campos alterados', async () => {
    const form = create();
    form.form.title = '  Noite no Elísio ';
    form.form.voiceUrl = '';
    form.toggleTag('Casual');

    expect(form.buildChanges()).toEqual({
      title: 'Noite no Elísio',
      voiceUrl: null,
      tags: ['PVE', 'Casual'],
    });
  });

  it('sem mudanças, fecha sem chamar a API', async () => {
    const form = create();
    let cancelled = false;
    form.cancelled.subscribe(() => (cancelled = true));
    await form.save();
    expect(updateSession).not.toHaveBeenCalled();
    expect(cancelled).toBeTrue();
  });

  it('não deixa as vagas ficarem abaixo dos confirmados', async () => {
    const form = create();
    form.form.maxPlayers = 2;
    await form.save();
    expect(updateSession).not.toHaveBeenCalled();
    expect(form.error()).toContain('3 confirmados');
  });

  it('recusa link de voz sem https', async () => {
    const form = create();
    form.form.voiceUrl = 'http://discord.gg/abc';
    await form.save();
    expect(updateSession).not.toHaveBeenCalled();
    expect(form.voiceError()).toContain('https://');
  });

  it('manda o novo horário em UTC e avisa a tela ao salvar', async () => {
    const form = create();
    let saved = false;
    form.saved.subscribe(() => (saved = true));
    const next = new Date(Date.now() + 48 * 60 * 60_000);
    next.setSeconds(0, 0);
    const local = new Date(next.getTime() - next.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    form.form.scheduledAt = local;

    await form.save();

    expect(updateSession).toHaveBeenCalledOnceWith('session-1', {
      scheduledAt: next.toISOString(),
    });
    expect(saved).toBeTrue();
  });
});
