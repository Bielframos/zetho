import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../auth/auth.store';
import { InAppNotification, InAppNotificationStore } from './in-app-notification.store';
import { NotificationsSheetComponent } from './notifications-sheet.component';

describe('Sino na barra inferior (variante nav)', () => {
  const unread = signal(0);
  const notifications = signal<InAppNotification[]>([]);
  const markAllAsRead = jasmine.createSpy('markAllAsRead').and.callFake(async () => {
    notifications.update((items) => items.map((item) => ({ ...item, read: true })));
    unread.set(0);
  });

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
            notifications,
            markAllAsRead,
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

  beforeEach(() => {
    unread.set(0);
    notifications.set([]);
  });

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

  it('filtra a lista e atualiza o contador e o estado vazio ao marcar todas como lidas', () => {
    notifications.set([
      { id: '1', type: 'entry_like', title: 'Curtida', read: false, createdAt: 'Agora' },
      {
        id: '2', type: 'session_invite', title: 'Convite da partida',
        read: true, createdAt: 'Ontem', status: 'pending', sessionId: 'partida',
      },
    ]);
    unread.set(1);
    const fixture = render();
    const panel: HTMLElement = fixture.nativeElement.querySelector('dialog');
    const [all, unreadFilter, invites] =
      panel.querySelectorAll<HTMLButtonElement>('[aria-label="Filtrar notificações"] button');
    const titles = () => Array.from(panel.querySelectorAll('article h3'), (title) => title.textContent?.trim());

    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual(['Curtida', 'Convite da partida']);

    invites.click();
    fixture.detectChanges();
    expect(invites.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual(['Convite da partida']);
    const actions = panel.querySelectorAll<HTMLButtonElement>('article button');
    expect(Array.from(actions, (button) => button.getAttribute('aria-label'))).toEqual([
      'Confirmar convite', 'Recusar convite', 'Ver Jogatina', 'Excluir notificação',
    ]);
    expect(Array.from(actions, (button) => button.textContent?.trim())).toEqual([
      'Confirmar', 'Recusar', '', '',
    ]);
    expect(Array.from(panel.querySelectorAll('article footer button'))).toEqual([actions[2], actions[3]]);

    unreadFilter.click();
    fixture.detectChanges();
    expect(unreadFilter.textContent?.trim()).toMatch(/Não lidas\s*1/);
    expect(titles()).toEqual(['Curtida']);
    const markAll = panel.querySelector<HTMLButtonElement>('[aria-label="Marcar todas como lidas"]')!;
    markAll.click();
    fixture.detectChanges();
    expect(unreadFilter.getAttribute('aria-pressed')).toBe('true');
    expect(unreadFilter.textContent?.trim()).toBe('Não lidas');
    expect(titles()).toEqual([]);
    expect(panel.querySelector('[role="status"]')?.textContent).toContain('Nenhuma notificação não lida');
    expect(markAll.getAttribute('aria-disabled')).toBe('true');
  });

  it('mantém o título completo e converte trechos de comentários em texto legível', () => {
    const title = 'Bia respondeu a uma discussão com um título muito comprido';
    notifications.set([{
      id: '1',
      type: 'game_comment',
      title,
      senderGamertag: 'Bia',
      message: '<p>Primeiro &amp; segundo</p><p>Mais texto <strong>legível</strong></p><script>ignorar</script>',
      targetUrl: '/jogo/teste/forum',
      read: false,
      createdAt: 'Agora',
    }]);
    const fixture = render();
    const article: HTMLElement = fixture.nativeElement.querySelector('article');
    expect(article.querySelector('h3')?.textContent?.trim()).toBe(title);
    expect(article.querySelector('p')?.textContent?.trim()).toBe('Primeiro & segundo\nMais texto legível');
    expect(article.querySelector('p strong, script')).toBeNull();
    expect(article.textContent?.match(/Bia/g)?.length).toBe(1);
    expect(article.querySelector('[aria-label="Ver discussão no Fórum"]')).not.toBeNull();
  });
});
