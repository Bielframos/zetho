import { Component, DestroyRef, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { QuickLogDialog } from '../../core/zEntries/quick-log/quick-log-dialog.service';
import { QuickLogShortcut } from './quick-log-shortcut';

@Component({ template: '' })
class Page {}

describe('QuickLogShortcut (atalho Registrar do PWA)', () => {
  let open: jasmine.Spy;

  function setup(authenticated: boolean, platform: 'browser' | 'server' = 'browser') {
    open = jasmine.createSpy('open');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'feed', component: Page }]),
        { provide: PLATFORM_ID, useValue: platform },
        {
          provide: AuthStore,
          useValue: { ready: Promise.resolve(), isAuthenticated: () => authenticated },
        },
        { provide: QuickLogDialog, useValue: { open } },
      ],
    });
    const shortcut = TestBed.inject(QuickLogShortcut);
    return { shortcut, router: TestBed.inject(Router) };
  }

  it('com sessão, tira ?acao=registrar da URL e abre o diálogo uma vez', async () => {
    const { shortcut, router } = setup(true);
    await router.navigateByUrl('/feed?acao=registrar&utm=pwa');
    await shortcut.handle();

    expect(router.url).toBe('/feed?utm=pwa');
    expect(open).toHaveBeenCalledTimes(1);
    await shortcut.handle();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('reage sozinho às navegações depois de registrado', async () => {
    const { shortcut, router } = setup(true);
    shortcut.register(TestBed.inject(DestroyRef));
    await router.navigateByUrl('/feed?acao=registrar');
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/feed');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('sem sessão, só limpa o parâmetro', async () => {
    const { shortcut, router } = setup(false);
    await router.navigateByUrl('/feed?acao=registrar');
    await shortcut.handle();
    expect(router.url).toBe('/feed');
    expect(open).not.toHaveBeenCalled();
  });

  it('ignora outros valores e não faz nada no servidor', async () => {
    const browser = setup(true);
    await browser.router.navigateByUrl('/feed?acao=outra');
    await browser.shortcut.handle();
    expect(browser.router.url).toBe('/feed?acao=outra');
    expect(open).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const server = setup(true, 'server');
    await server.router.navigateByUrl('/feed?acao=registrar');
    await server.shortcut.handle();
    expect(server.router.url).toBe('/feed?acao=registrar');
    expect(open).not.toHaveBeenCalled();
  });
});
