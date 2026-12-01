import { Component, computed, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { App } from './app';
import { AuthStore } from './core/auth/auth.store';
import { ProfileStore } from './core/userProfiles/profile.store';
import { ZCoinsService } from './core/zCoins/zcoins.service';
import { InAppNotificationStore } from './core/system/notifications/in-app-notification.store';
import { QuickLogDialog } from './core/zEntries/quick-log/quick-log-dialog.service';
import { NotificationsSheetComponent } from './core/system/notifications/notifications-sheet.component';
import { ZCoinBalance } from './shared/ui/z-coin-balance';
import { UiFounderBadge } from './shared/ui/founder-badge';
import { ColorModeSelector } from './shared/ui/color-mode-selector';
import { ToasterComponent } from './core/system/notifications/toaster.component';
import { PwaPromptsComponent } from './core/system/pwa/pwa-prompts.component';

@Component({ template: '' })
class Page {}

@Component({ selector: 'app-notifications-sheet', template: '<button type="button" aria-label="Notificações"></button>' })
class NotificationsStub {
  variant = input<string>('floating');
}
@Component({ selector: 'app-z-coin-balance', template: '' })
class BalanceStub {
  compact = input(false);
}
@Component({ selector: 'ui-founder-badge', template: '' })
class FounderStub {
  gamertag = input<string | null | undefined>();
}
@Component({ selector: 'ui-color-mode-selector', template: '' })
class ColorModeStub {}
@Component({ selector: 'app-toaster', template: '' })
class ToasterStub {}
@Component({ selector: 'app-pwa-prompts', template: '' })
class PwaStub {
  aboveBottomNav = input(false);
}

describe('Navegação do shell (HOM-3)', () => {
  let fixture: ComponentFixture<App>;
  let quickLog: jasmine.SpyObj<Pick<QuickLogDialog, 'open'>>;
  const user = signal<{ $id: string; name: string } | null>(null);
  const profile = signal<{ $id: string; userId: string; gamertag: string } | null>(null);

  async function render(authenticated: boolean, url = '/feed') {
    user.set(authenticated ? { $id: 'user-ana', name: 'Ana' } : null);
    profile.set(authenticated ? { $id: 'profile-ana', userId: 'user-ana', gamertag: 'ana' } : null);
    quickLog = jasmine.createSpyObj('QuickLogDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'feed', component: Page },
          { path: 'noticias', component: Page },
          { path: 'buscar', component: Page },
        ]),
        {
          provide: AuthStore,
          useValue: {
            ready: Promise.resolve(),
            user,
            profile,
            isAuthenticated: computed(() => user() !== null),
            isAdmin: () => false,
            activeTheme: () => null,
            avatarUrl: () => '',
          },
        },
        {
          provide: ProfileStore,
          useValue: {
            current: () => null,
            activeTheme: () => null,
            avatarUrl: () => '',
            itsMe: () => false,
          },
        },
        { provide: ZCoinsService, useValue: { recordDailyLogin: () => Promise.resolve() } },
        {
          provide: InAppNotificationStore,
          useValue: { startAutoRefresh: () => undefined, clear: () => undefined },
        },
        { provide: QuickLogDialog, useValue: quickLog },
      ],
    }).overrideComponent(App, {
      remove: {
        imports: [
          NotificationsSheetComponent,
          ZCoinBalance,
          UiFounderBadge,
          ColorModeSelector,
          ToasterComponent,
          PwaPromptsComponent,
        ],
      },
      add: {
        imports: [NotificationsStub, BalanceStub, FounderStub, ColorModeStub, ToasterStub, PwaStub],
      },
    });
    fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const bottomNav = () =>
    fixture.nativeElement.querySelector('nav[aria-label="Navegação inferior"]') as HTMLElement;
  const bottomItems = () =>
    Array.from(bottomNav().querySelector('div')!.children) as HTMLElement[];
  const labelOf = (element: HTMLElement) =>
    element.getAttribute('aria-label') ??
    element.querySelector('[aria-label]')?.getAttribute('aria-label');

  afterEach(() => fixture?.destroy());

  it('logado: Feed, Busca, Registrar no centro, Notificações e Perfil', async () => {
    await render(true);
    expect(bottomItems().map(labelOf)).toEqual([
      'Feed',
      'Buscar jogos',
      'Registrar jogo',
      'Notificações',
      'Meu perfil',
    ]);
    const notifications = bottomItems()[3];
    expect(notifications.tagName.toLowerCase()).toBe('app-notifications-sheet');
    const bell = fixture.debugElement
      .queryAll(By.directive(NotificationsStub))
      .map((node) => node.componentInstance as NotificationsStub);
    expect(bell.map((item) => item.variant())).toContain('nav');
    // Ranking sai da barra e segue no menu.
    expect(bottomNav().textContent).not.toContain('Rankings');
    expect(bottomNav().querySelector('[aria-label="Rankings"]')).toBeNull();
  });

  it('Registrar (barra inferior e barra lateral) abre o diálogo global', async () => {
    await render(true);
    (bottomNav().querySelector('[aria-label="Registrar jogo"]') as HTMLButtonElement).click();
    expect(quickLog.open).toHaveBeenCalledTimes(1);

    const sidebarButton = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('aside button'),
    ).find((button) => button.textContent?.includes('Registrar jogo'));
    expect(sidebarButton).toBeDefined();
    sidebarButton!.click();
    expect(quickLog.open).toHaveBeenCalledTimes(2);
  });

  it('itens da barra têm área de toque de 44px e rótulo acessível', async () => {
    await render(true);
    for (const item of bottomItems()) {
      expect(labelOf(item)).withContext(item.outerHTML).toBeTruthy();
      if (item.tagName.toLowerCase() !== 'app-notifications-sheet')
        expect(item.classList).withContext(labelOf(item)!).toContain('h-11');
    }
  });

  it('o menu fica no cabeçalho e não repete o sino, que está na barra', async () => {
    await render(true);
    const menuButton = fixture.nativeElement.querySelector(
      'main header button[aria-label="Abrir menu"]',
    ) as HTMLButtonElement;
    expect(menuButton).not.toBeNull();
    expect(bottomNav().querySelector('[aria-label="Abrir menu"]')).toBeNull();

    const sheets = fixture.debugElement
      .queryAll(By.directive(NotificationsStub))
      .map((node) => (node.componentInstance as NotificationsStub).variant());
    // Um na barra lateral do desktop (menu) e um na barra inferior (nav); nenhum no menu mobile.
    expect(sheets.sort()).toEqual(['menu', 'nav']);
    const mobileMenu = fixture.nativeElement.querySelector('dialog[aria-labelledby="mobile-menu-title"]');
    expect(mobileMenu.querySelector('app-notifications-sheet')).toBeNull();
    expect(mobileMenu.textContent).toContain('Rankings');
  });

  it('visitante: Início, Busca, Criar conta, Rankings e Entrar, sem Registrar nem sino', async () => {
    await render(false, '/noticias');
    expect(bottomItems().map(labelOf)).toEqual([
      'Início',
      'Buscar jogos',
      'Criar conta',
      'Rankings',
      'Entrar',
    ]);
    expect(bottomNav().querySelector('app-notifications-sheet')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Registrar jogo');
    expect(
      (bottomNav().querySelector('[aria-label="Criar conta"]') as HTMLAnchorElement).getAttribute('href'),
    ).toBe('/registrar');
  });
});
