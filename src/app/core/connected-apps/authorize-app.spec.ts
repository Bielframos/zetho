import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthStore } from '../auth/auth.store';
import { navigateAfterSignIn } from '../auth/post-sign-in';
import { AuthorizeAppPage } from './authorize-app';
import { ConnectedAppsService } from './connected-apps.service';
import { savePendingAuthorization, takePendingAuthorizationPath } from './pending-authorization';

const query = { client_id: 'https://app.example/client.json', state: 'a&b=c', extra: 'x' };
const params = { client_id: query.client_id, state: query.state };

describe('AuthorizeAppPage', () => {
  let apps: jasmine.SpyObj<ConnectedAppsService>;
  let navigate: jasmine.Spy;

  async function render(authenticated = true, pending = false) {
    TestBed.configureTestingModule({
      imports: [AuthorizeAppPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: ConnectedAppsService, useValue: apps },
        {
          provide: AuthStore,
          useValue: {
            ready: Promise.resolve(),
            isAuthenticated: () => authenticated,
            pendingAccount: () => (pending ? {} : null),
            profile: signal({ gamertag: 'ana' }),
            avatarUrl: () => 'data:,',
          },
        },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    const fixture = TestBed.createComponent(AuthorizeAppPage);
    await settle(fixture);
    return fixture;
  }
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const button = (fixture: ComponentFixture<unknown>, label: string) =>
    [...fixture.nativeElement.querySelectorAll('button')].find(
      (el: HTMLElement) => el.textContent?.trim() === label,
    ) as HTMLButtonElement;

  beforeEach(() => {
    sessionStorage.clear();
    apps = jasmine.createSpyObj('ConnectedAppsService', ['preview', 'decide', 'leaveTo']);
    apps.preview.and.resolveTo({
      client: 'Claude',
      redirectHost: 'claude.ai',
      scopes: [{ id: 'zetho:read', label: 'Ver seu perfil' }],
    });
    apps.decide.and.resolveTo({ redirectTo: 'https://claude.ai/back?code=1' });
  });

  it('mostra aplicativo, conta e permissões e só autoriza no clique', async () => {
    const fixture = await render();
    const text = fixture.nativeElement.textContent;
    for (const part of ['Conectar Claude', '@ana', 'Ver seu perfil', 'claude.ai']) expect(text).toContain(part);
    expect(apps.preview).toHaveBeenCalledOnceWith(params);
    expect(apps.decide).not.toHaveBeenCalled();

    button(fixture, 'Autorizar').click();
    await settle(fixture);
    expect(apps.decide).toHaveBeenCalledOnceWith(params, true);
    expect(apps.leaveTo).toHaveBeenCalledOnceWith('https://claude.ai/back?code=1');
  });

  it('cancelar devolve a recusa ao aplicativo', async () => {
    const fixture = await render();
    button(fixture, 'Cancelar').click();
    await settle(fixture);
    expect(apps.decide).toHaveBeenCalledOnceWith(params, false);
  });

  it('não oferece autorizar um aplicativo recusado pela API', async () => {
    apps.preview.and.rejectWith(Object.assign(new Error('x'), { status: 400 }));
    const fixture = await render();
    expect(button(fixture, 'Autorizar')).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('Nenhum acesso foi concedido');
    expect(apps.leaveTo).not.toHaveBeenCalled();
  });

  it('sem sessão, leva à entrada e retoma o pedido depois', async () => {
    await render(false);
    expect(apps.preview).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledOnceWith('/entrar', { replaceUrl: true });

    navigate.calls.reset();
    const intent = { bind: () => {}, returnPath: () => null };
    await navigateAfterSignIn(TestBed.inject(Router), intent as never, 'f', { founder: false, campaign: null });
    const target = new URL(navigate.calls.mostRecent().args[0], 'https://zetho.test');
    expect(target.pathname).toBe('/conectar-aplicativo');
    expect(Object.fromEntries(target.searchParams)).toEqual(params);
    expect(takePendingAuthorizationPath()).toBeNull();
  });

  it('descarta um pedido guardado há muito tempo', () => {
    savePendingAuthorization(params);
    const now = Date.now();
    spyOn(Date, 'now').and.returnValue(now + 16 * 60 * 1000);
    expect(takePendingAuthorizationPath()).toBeNull();
  });
});
