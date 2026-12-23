import { Location } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  Router,
  UrlTree,
} from '@angular/router';
import { AcquisitionAnalytics } from '../acquisition/acquisition-analytics.service';
import { NotificationStore } from '../system/notifications/notification.store';
import { UserProfileService } from '../userProfiles/userProfile.service';
import { pendingProfileGuard } from './auth.guards';
import { AuthService } from './auth.service';
import { AuthStore } from './auth.store';
import { beginOAuthFlow } from './oauth';
import { OAuthCallbackPage } from './pages/oauth-callback/oauth-callback';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { SocialApi } from '../../shared/infra/social-api';

const socialUser = {
  $id: 'oauth-user',
  name: '',
  email: 'gamer@example.com',
  emailVerification: true,
} as any;

function setupStore(profile: object | null) {
  const emit = jasmine.createSpy('emit');
  const service = {
    createOAuthSession: jasmine.createSpy().and.resolveTo({}),
    getLoggedInUser: jasmine.createSpy().and.resolveTo(socialUser),
    login: jasmine.createSpy().and.resolveTo({}),
    completeRegistration: jasmine.createSpy().and.resolveTo({
      $id: 'profile',
      fingerprint: 'fp',
      gamertag: 'gamer_one',
      registration: { created: true, inviteAccepted: false },
    }),
    signUpMethod: jasmine.createSpy().and.resolveTo('google'),
    updateAccountName: jasmine
      .createSpy()
      .and.callFake(async (name: string) => ({ ...socialUser, name })),
    createJWT: jasmine.createSpy().and.resolveTo('jwt'),
    createEmailVerification: jasmine.createSpy().and.resolveTo(),
  };
  const profiles = {
    getProfileByUserId: jasmine.createSpy().and.resolveTo(profile),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: service },
      { provide: UserProfileService, useValue: profiles },
      { provide: NotificationStore, useValue: {} },
      { provide: AcquisitionAnalytics, useValue: { emit } },
    ],
  });
  return { store: TestBed.inject(AuthStore), service, emit, profiles };
}

describe('Social sign-in without a profile', () => {
  afterEach(() => sessionStorage.removeItem('zetho:oauth:pending'));

  it('keeps a new social account pending until it chooses a gamertag', async () => {
    const { store, service } = setupStore(null);
    expect(await store.signInWithOAuth('oauth-user', 'secret')).toBe(
      'needs-profile',
    );
    expect(service.createOAuthSession).toHaveBeenCalledOnceWith(
      'oauth-user',
      'secret',
    );
    expect(store.isAuthenticated()).toBeFalse();
    expect(store.pendingAccount()?.$id).toBe('oauth-user');
  });

  it('signs an existing account straight in', async () => {
    const { store } = setupStore({ $id: 'profile', gamertag: 'old' });
    expect(await store.signInWithOAuth('oauth-user', 'secret')).toBe(
      'signed-in',
    );
    expect(store.isAuthenticated()).toBeTrue();
    expect(store.pendingAccount()).toBeNull();
  });

  it('rejects a token that resolves to a different account', async () => {
    const { store, service } = setupStore(null);
    service.getLoggedInUser.and.resolveTo({ ...socialUser, $id: 'other' });
    await expectAsync(
      store.signInWithOAuth('oauth-user', 'secret'),
    ).toBeRejected();
    expect(store.pendingAccount()).toBeNull();
    expect(store.isAuthenticated()).toBeFalse();
  });

  it('completes the profile without a password and reports the provider once', async () => {
    const { store, service, emit } = setupStore(null);
    await store.signInWithOAuth('oauth-user', 'secret');
    await store.completePendingRegistration(
      'gamer_one',
      'invite',
      true,
      'discord',
    );
    expect(service.completeRegistration).toHaveBeenCalledOnceWith(
      'gamer_one',
      'invite',
      true,
    );
    expect(service.signUpMethod).toHaveBeenCalledOnceWith('discord');
    expect(emit).toHaveBeenCalledOnceWith('sign_up', {
      method: 'google',
      invite_status: 'none',
    });
    expect(store.isAuthenticated()).toBeTrue();
    expect(store.user()?.name).toBe('gamer_one');
    expect(store.pendingAccount()).toBeNull();
  });

  it('does not report a sign-up for a profile that already existed', async () => {
    const { store, service, emit } = setupStore(null);
    service.completeRegistration.and.resolveTo({
      fingerprint: 'fp',
      registration: { created: false, inviteAccepted: false },
    });
    await store.signInWithOAuth('oauth-user', 'secret');
    await store.completePendingRegistration('gamer_one');
    expect(emit).not.toHaveBeenCalled();
    expect(service.signUpMethod).not.toHaveBeenCalled();
  });

  it('keeps the account pending when the profile cannot be created', async () => {
    const { store, service } = setupStore(null);
    await store.signInWithOAuth('oauth-user', 'secret');
    service.completeRegistration.and.rejectWith({
      code: 400,
      type: 'REGISTRATION_INVITE_INVALID',
    });
    await expectAsync(
      store.completePendingRegistration('gamer_one', 'bad'),
    ).toBeRejected();
    expect(store.pendingAccount()?.$id).toBe('oauth-user');
    expect(store.isAuthenticated()).toBeFalse();
  });

  it('sends a password login without profile to the gamertag step', async () => {
    const { store } = setupStore(null);
    await expectAsync(
      store.login('gamer@example.com', 'password123'),
    ).toBeRejectedWith({ code: 'profile_pending' });
    expect(store.pendingAccount()?.$id).toBe('oauth-user');
  });
});

describe('Gamertag step guard', () => {
  function run(state: { authenticated: boolean; pending: boolean }) {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: AuthStore,
          useValue: {
            ready: Promise.resolve(),
            isAuthenticated: () => state.authenticated,
            pendingAccount: () => (state.pending ? socialUser : null),
          },
        },
      ],
    });
    return TestBed.runInInjectionContext(
      () => pendingProfileGuard({} as any, []) as Promise<boolean | UrlTree>,
    );
  }

  it('lets only a pending account in', async () => {
    expect(await run({ authenticated: false, pending: true })).toBeTrue();
  });

  it('sends visitors without a pending account to sign in', async () => {
    const result = (await run({ authenticated: false, pending: false })) as UrlTree;
    expect(result.toString()).toBe('/entrar');
  });

  it('sends complete accounts to the feed', async () => {
    const result = (await run({ authenticated: true, pending: false })) as UrlTree;
    expect(result.toString()).toBe('/feed');
  });
});

describe('OAuth return page', () => {
  let signInWithOAuth: jasmine.Spy;
  let navigate: jasmine.Spy;
  let replaceState: jasmine.Spy;

  function open(
    query: Record<string, string>,
    result: 'needs-profile' | 'signed-in' = 'needs-profile',
  ) {
    signInWithOAuth = jasmine.createSpy().and.resolveTo(result);
    navigate = jasmine.createSpy().and.resolveTo(true);
    replaceState = jasmine.createSpy();
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
        { provide: Router, useValue: { navigate, navigateByUrl: navigate } },
        { provide: Location, useValue: { replaceState } },
        {
          provide: AuthStore,
          useValue: { signInWithOAuth, profile: () => ({ fingerprint: 'fp' }) },
        },
      ],
    });
    return TestBed.runInInjectionContext(() => new OAuthCallbackPage());
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  afterEach(() => {
    sessionStorage.removeItem('zetho:oauth:flow');
    sessionStorage.removeItem('zetho:oauth:pending');
  });

  it('refuses a return that this tab did not start, without creating a session', async () => {
    const page = open({ userId: 'attacker', secret: 's', state: 'forged' });
    await settle();
    expect(replaceState).toHaveBeenCalledWith('/entrar/oauth');
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(page.error()).toContain('não é mais válido');
  });

  it('sends a new social account to choose a gamertag, keeping the invitation', async () => {
    const flow = beginOAuthFlow(sessionStorage, {
      provider: 'google',
      invite: 'abc',
      campaign: 'tropical-6',
    })!;
    open({ userId: 'oauth-user', secret: 's', state: flow.state });
    await settle();
    expect(signInWithOAuth).toHaveBeenCalledOnceWith('oauth-user', 's');
    expect(navigate).toHaveBeenCalledWith(['/entrar/gamertag'], {
      replaceUrl: true,
    });
    expect(
      JSON.parse(sessionStorage.getItem('zetho:oauth:pending')!),
    ).toEqual({
      userId: 'oauth-user',
      provider: 'google',
      campaign: 'tropical-6',
      invite: 'abc',
    });
  });

  it('returns to the club poll after sign-in, ignoring arbitrary redirect URLs', async () => {
    const flow = beginOAuthFlow(sessionStorage, {
      provider: 'google',
      club: 'votacao',
    })!;
    open({
      userId: 'oauth-user',
      secret: 's',
      state: flow.state,
      clube: 'https://example.org',
    }, 'signed-in');
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/clube-do-jogo/votacao'], {
      replaceUrl: true,
    });
  });

  it('sends an existing account to the founder page only through the stored flag', async () => {
    const flow = beginOAuthFlow(sessionStorage, {
      provider: 'discord',
      founder: true,
    })!;
    open({ userId: 'oauth-user', secret: 's', state: flow.state }, 'signed-in');
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/fundador'], { replaceUrl: true });
  });
});

describe('AuthService social sessions', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        { provide: UserProfileService, useValue: {} },
        { provide: SocialApi, useValue: {} },
      ],
    }),
  );

  it('reuses the session of the same account and replaces a stale one', async () => {
    const service = TestBed.inject(AuthService);
    const exists = { type: 'user_session_already_exists', code: 401 };
    const create = spyOn(appwrite.account, 'createSession').and.rejectWith(
      exists,
    );
    const current = spyOn(service, 'getLoggedInUser').and.resolveTo({
      $id: 'oauth-user',
    } as any);
    const logout = spyOn(service, 'logout').and.resolveTo({} as any);
    expect(await service.createOAuthSession('oauth-user', 's')).toEqual(
      jasmine.objectContaining({ $id: 'oauth-user' }),
    );
    expect(logout).not.toHaveBeenCalled();

    current.and.resolveTo({ $id: 'someone-else' } as any);
    create.and.returnValues(Promise.reject(exists), Promise.resolve({} as any));
    await service.createOAuthSession('oauth-user', 's');
    expect(logout).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('derives the sign-up method from the linked identity', async () => {
    const service = TestBed.inject(AuthService);
    const identities = spyOn(appwrite.account, 'listIdentities').and.resolveTo({
      total: 1,
      identities: [{ provider: 'discord' }],
    } as any);
    expect(await service.signUpMethod('google')).toBe('discord');
    identities.and.resolveTo({ total: 0, identities: [] } as any);
    expect(await service.signUpMethod()).toBe('password');
    identities.and.rejectWith(new Error('offline'));
    expect(await service.signUpMethod('google')).toBe('google');
  });
});

describe('Gamertag step page', () => {
  afterEach(() => sessionStorage.removeItem('zetho:oauth:pending'));

  it('creates the profile with the stored invitation and continues to onboarding', async () => {
    const { OAuthProfilePage } = await import(
      './pages/oauth-profile/oauth-profile'
    );
    sessionStorage.setItem(
      'zetho:oauth:pending',
      JSON.stringify({
        userId: 'oauth-user',
        provider: 'google',
        campaign: 'tropical-6',
        invite: 'abc',
      }),
    );
    let profile: object | null = null;
    const complete = jasmine.createSpy().and.callFake(async () => {
      profile = { gamertag: 'gamer_one' };
    });
    const navigate = jasmine.createSpy().and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate } },
        {
          provide: UserProfileService,
          useValue: { isValidGamertag: jasmine.createSpy().and.resolveTo(true) },
        },
        {
          provide: AuthStore,
          useValue: {
            pendingAccount: () => socialUser,
            profile: () => profile,
            completePendingRegistration: complete,
          },
        },
      ],
    });
    const page = TestBed.runInInjectionContext(() => new OAuthProfilePage());
    expect(page.inviteExpanded()).toBeTrue();
    expect(page.form.controls.inviteCode.value).toBe('abc');
    expect(page.providerLabel()).toBe('Google');
    page.form.controls.gamertag.setValue('gamer_one');
    await new Promise((resolve) => setTimeout(resolve));
    await page.submit();
    expect(complete).toHaveBeenCalledOnceWith('gamer_one', 'abc', false, 'google');
    expect(navigate).toHaveBeenCalledWith(['/comecar'], {
      queryParams: { tema: 'tropical-6' },
      replaceUrl: true,
    });
  });
});
