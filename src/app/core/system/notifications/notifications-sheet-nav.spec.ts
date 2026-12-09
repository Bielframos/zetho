import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../auth/auth.store';
import { InAppNotificationStore } from './in-app-notification.store';
import { NotificationsSheetComponent } from './notifications-sheet.component';

describe('Sino na barra inferior (variante nav)', () => {
  const unread = signal(0);

  function render(variant: 'nav' | 'menu' = 'nav') {
    TestBed.configureTestingModule({
      imports: [NotificationsSheetComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { profile: () => null, user: () => null } },
        {
          provide: InAppNotificationStore,
          useValue: {
            unreadCount: unread,
            notifications: signal([]),
            loadNotifications: () => Promise.resolve(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(NotificationsSheetComponent);
    fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => unread.set(0));

  it('tem área de toque de 44px e rótulo sem contador quando não há não lidas', () => {
    const fixture = render();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(button.classList).toContain('h-11');
    expect(button.getAttribute('aria-label')).toBe('Notificações');
    expect(button.textContent?.trim()).toBe('');
  });

  it('mostra o contador de não lidas visível e no rótulo acessível', () => {
    unread.set(3);
    const fixture = render();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(button.getAttribute('aria-label')).toBe('Notificações, 3 não lidas');
    const badge = button.querySelector('span[aria-hidden="true"]');
    expect(badge?.textContent?.trim()).toBe('3');
  });

  it('a variante do menu continua com o texto visível', () => {
    const fixture = render('menu');
    expect(fixture.nativeElement.querySelector('button').textContent).toContain('Notificações');
  });
});
