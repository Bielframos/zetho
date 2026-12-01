import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BlocksStore } from '../../../safety/blocks.store';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { AuthStore } from '../../auth.store';
import { BlockedProfiles } from './blocked-profiles';

describe('BlockedProfiles', () => {
  function render(items: unknown[]) {
    TestBed.configureTestingModule({
      imports: [BlockedProfiles],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: signal({ $id: 'u1' }) } },
        { provide: NotificationStore, useValue: { show: () => {} } },
        {
          provide: BlocksStore,
          useValue: {
            status: signal('ready'),
            items: signal(items),
            ensureLoaded: async () => {},
            isPending: () => false,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(BlockedProfiles);
    fixture.detectChanges();
    return fixture;
  }

  it('usa o cabeçalho de seção compartilhado, sem título grande', () => {
    const fixture = render([]);
    const h2 = fixture.nativeElement.querySelector('h2') as HTMLElement;
    expect(h2.textContent?.trim()).toBe('Perfis bloqueados');
    expect(h2.className).toContain('text-base');
    expect(h2.className).not.toContain('text-2xl');
    expect(fixture.nativeElement.querySelector('section').getAttribute('aria-labelledby')).toBe(h2.id);
    expect(fixture.nativeElement.textContent).toContain('Não podem seguir, responder nem convidar você.');
  });

  it('mostra o estado vazio', () => {
    const fixture = render([]);
    expect(fixture.nativeElement.textContent).toContain('Ninguém bloqueado.');
  });

  it('lista cada perfil com o botão Desbloquear', () => {
    const fixture = render([{ profileId: 'p1', gamertag: 'fulano', avatarUrl: 'x.png', blockedAt: '2026-01-02T00:00:00Z' }]);
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Desbloquear @fulano');
  });
});
