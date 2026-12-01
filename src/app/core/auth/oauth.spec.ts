import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { AuthService } from './auth.service';
import { OAuthButtons } from './components/oauth-buttons';
import {
  beginOAuthFlow,
  consumeOAuthFlow,
  ENABLED_OAUTH_PROVIDERS,
  enabledOAuthProviders,
  OAUTH_FLOW_TTL_MS,
  readPendingOAuthProfile,
  savePendingOAuthProfile,
  signUpMethodFor,
} from './oauth';

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

describe('OAuth configuration and flow', () => {
  it('shows no provider unless the public configuration lists a known one', () => {
    expect(enabledOAuthProviders([])).toEqual([]);
    expect(enabledOAuthProviders(undefined)).toEqual([]);
    expect(
      enabledOAuthProviders(['discord', 'facebook', 'google', 'discord', 3]),
    ).toEqual(['discord', 'google']);
  });

  it('reports the sign-up method as the provider or password', () => {
    expect(signUpMethodFor('google')).toBe('google');
    expect(signUpMethodFor('discord')).toBe('discord');
    expect(signUpMethodFor('email')).toBe('password');
    expect(signUpMethodFor(undefined)).toBe('password');
  });

  it('accepts only the flow started in this tab, once and before it expires', () => {
    const storage = new MemoryStorage();
    const flow = beginOAuthFlow(
      storage,
      { provider: 'google', campaign: 'tropical-6', invite: ' abc ' },
      1000,
    )!;
    expect(flow.state).toMatch(/^[0-9a-f]{32}$/);
    expect(flow.invite).toBe('abc');
    expect(consumeOAuthFlow(storage, 'forged', 1000)).toBeNull();
    // A wrong state still consumes the stored flow.
    expect(consumeOAuthFlow(storage, flow.state, 1000)).toBeNull();

    const fresh = beginOAuthFlow(storage, { provider: 'discord' }, 1000)!;
    expect(consumeOAuthFlow(storage, fresh.state, 2000)).toEqual(
      jasmine.objectContaining({ provider: 'discord', founder: false }),
    );
    expect(consumeOAuthFlow(storage, fresh.state, 2000)).toBeNull();

    const late = beginOAuthFlow(storage, { provider: 'google' }, 1000)!;
    expect(
      consumeOAuthFlow(storage, late.state, 1000 + OAUTH_FLOW_TTL_MS + 1),
    ).toBeNull();
  });

  it('drops invalid campaign and invitation values from the stored flow', () => {
    const storage = new MemoryStorage();
    const flow = beginOAuthFlow(storage, {
      provider: 'google',
      campaign: 'https://evil.example',
      invite: 'x'.repeat(65),
      founder: true,
    })!;
    expect(flow.campaign).toBeNull();
    expect(flow.invite).toBeNull();
    expect(flow.founder).toBeTrue();
  });

  it('refuses to start when the tab cannot keep the flow', () => {
    const blocked = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(beginOAuthFlow(blocked, { provider: 'google' })).toBeNull();
  });

  it('returns the pending profile context only to the same account', () => {
    const storage = new MemoryStorage();
    savePendingOAuthProfile(storage, {
      userId: 'u1',
      provider: 'discord',
      campaign: null,
      invite: 'code',
    });
    expect(readPendingOAuthProfile(storage, 'u2')).toBeNull();
    expect(readPendingOAuthProfile(storage, null)).toBeNull();
    expect(readPendingOAuthProfile(storage, 'u1')).toEqual({
      userId: 'u1',
      provider: 'discord',
      campaign: null,
      invite: 'code',
    });
  });
});

@Component({
  imports: [OAuthButtons],
  template: `<app-oauth-buttons origin="/registrar" campaign="tropical-6" invite="abc" [founder]="true" />`,
})
class ButtonsHost {}

describe('OAuthButtons', () => {
  let startOAuth: jasmine.Spy;
  function setup(providers: string[], query: Record<string, string> = {}) {
    startOAuth = jasmine.createSpy('startOAuth');
    TestBed.configureTestingModule({
      providers: [
        { provide: ENABLED_OAUTH_PROVIDERS, useValue: providers },
        { provide: AuthService, useValue: { startOAuth } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(ButtonsHost);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  afterEach(() => sessionStorage.removeItem('zetho:oauth:flow'));

  it('renders nothing when no provider is configured', () => {
    const el = setup([], { oauth: 'erro' });
    expect(el.querySelector('button')).toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('starts the provider with a fixed return page and no caller-controlled redirect', () => {
    const el = setup(['google', 'discord']);
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Continuar com Google',
      'Continuar com Discord',
    ]);
    buttons[1].click();
    expect(startOAuth).toHaveBeenCalledTimes(1);
    const [provider, success, failure] = startOAuth.calls.mostRecent().args;
    expect(provider).toBe('discord');
    const ok = new URL(success);
    expect(ok.pathname).toBe('/entrar/oauth');
    expect([...ok.searchParams.keys()]).toEqual(['state']);
    const stored = JSON.parse(sessionStorage.getItem('zetho:oauth:flow')!);
    expect(stored.state).toBe(ok.searchParams.get('state'));
    expect(stored).toEqual(
      jasmine.objectContaining({
        provider: 'discord',
        campaign: 'tropical-6',
        invite: 'abc',
        founder: true,
      }),
    );
    const fail = new URL(failure);
    expect(fail.pathname).toBe('/registrar');
    expect(fail.searchParams.get('oauth')).toBe('erro');
  });

  it('explains a failed return from the provider', () => {
    const el = setup(['google'], { oauth: 'erro' });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível entrar com a conta escolhida',
    );
  });
});
