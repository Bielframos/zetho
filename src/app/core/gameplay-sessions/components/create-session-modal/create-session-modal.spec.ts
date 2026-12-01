import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConnectionsService } from '../../../connections/connections.service';
import { GameService } from '../../../games/games.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { GameplaySessionsService } from '../../gameplay-sessions.service';
import { CreateSessionModalComponent } from './create-session-modal';

describe('CreateSessionModalComponent', () => {
  let createSession: jasmine.Spy;
  let show: jasmine.Spy;

  beforeEach(() => {
    createSession = jasmine
      .createSpy('createSession')
      .and.resolveTo({ $id: 'session-1' });
    show = jasmine.createSpy('show');
    TestBed.configureTestingModule({
      providers: [
        { provide: GameService, useValue: { searchGame: jasmine.createSpy() } },
        {
          provide: ConnectionsService,
          useValue: { searchConnections: jasmine.createSpy().and.resolveTo([]) },
        },
        { provide: NotificationStore, useValue: { show } },
        {
          provide: GameplaySessionsService,
          useValue: { createSession, currentProfileId: signal('host-1') },
        },
      ],
    }).overrideComponent(CreateSessionModalComponent, {
      set: { template: '', imports: [] },
    });
  });

  function create() {
    const fixture = TestBed.createComponent(CreateSessionModalComponent);
    fixture.detectChanges();
    return fixture;
  }

  function fillValidForm(modal: CreateSessionModalComponent) {
    modal.selectedGames.set([{ id: 'game-1', label: 'Hades' }]);
    modal.form.title = 'Noite no Tártaro';
    modal.form.maxPlayers = 4;
    modal.form.scheduledAt = new Date(Date.now() + 30 * 60 * 60_000)
      .toISOString()
      .slice(0, 16);
  }

  it('envia convites e link de voz junto com a criação', async () => {
    const modal = create().componentInstance;
    fillValidForm(modal);
    modal.form.voiceUrl = 'https://discord.gg/abc';
    modal.selectedInvitees.set([
      { id: 'friend-1', label: '@amiga' },
      { id: 'friend-2', label: '@amigo' },
    ]);
    const close = jasmine.createSpy('close');

    await modal.onSubmit({ close });

    expect(createSession).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        gameId: 'game-1',
        voiceUrl: 'https://discord.gg/abc',
        invitedProfileIds: ['friend-1', 'friend-2'],
      }),
    );
    expect(close).toHaveBeenCalled();
    expect(modal.selectedInvitees()).toEqual([]);
  });

  it('não cria com link de voz fora de https', async () => {
    const modal = create().componentInstance;
    fillValidForm(modal);
    modal.form.voiceUrl = 'http://discord.gg/abc';

    await modal.onSubmit({ close: () => {} });

    expect(createSession).not.toHaveBeenCalled();
    expect(modal.voiceError()).toContain('https://');
  });

  it('abre com o jogo da página já escolhido', () => {
    const fixture = create();
    fixture.componentRef.setInput('presetGame', {
      id: 'game-9',
      label: 'Celeste',
    });
    fixture.componentInstance.isOpen.set(true);
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedGames()).toEqual([
      { id: 'game-9', label: 'Celeste' },
    ]);
  });
});
