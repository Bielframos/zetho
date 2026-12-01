import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { UserProfileService } from '../userProfiles/userProfile.service';
import { SocialApi } from '../../shared/infra/social-api';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';

describe('Registration retry authentication', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        { provide: UserProfileService, useValue: {} },
        { provide: SocialApi, useValue: {} },
      ],
    }),
  );
  it('authenticates an existing account before resuming a partial registration', async () => {
    const service = TestBed.inject(AuthService);
    spyOn(appwrite.account, 'create').and.rejectWith({ code: 409 });
    spyOn(service, 'getLoggedInUser').and.returnValues(
      // No stale session before the signup, none after the duplicate account…
      Promise.resolve(null),
      Promise.resolve(null),
      // …until the password authenticates it.
      Promise.resolve({ $id: 'owner', email: 'test@example.com' } as any),
    );
    const login = spyOn(service, 'login').and.resolveTo({
      $id: 'session',
    } as any);
    const complete = spyOn(service, 'completeRegistration').and.resolveTo({
      fingerprint: 'f',
    } as any);
    await service.register(
      'test@example.com',
      'password123',
      'Test',
      'player',
      'invite',
    );
    expect(login).toHaveBeenCalledWith('test@example.com', 'password123');
    expect(complete).toHaveBeenCalledWith('player', 'invite', false);
  });
  it('never completes a profile for a different active account', async () => {
    const service = TestBed.inject(AuthService);
    spyOn(appwrite.account, 'create').and.rejectWith({ code: 409 });
    spyOn(service, 'getLoggedInUser').and.resolveTo({
      $id: 'different',
      email: 'different@example.com',
    } as any);
    // Closing the stale session failed, so the other account stays active.
    spyOn(service, 'logout').and.rejectWith(new Error('offline'));
    spyOn(service, 'login').and.resolveTo({ $id: 'session' } as any);
    const complete = spyOn(service, 'completeRegistration');
    await expectAsync(
      service.register('test@example.com', 'password123', 'Test', 'player'),
    ).toBeRejected();
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('Registration account name', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        { provide: UserProfileService, useValue: {} },
        { provide: SocialApi, useValue: {} },
      ],
    }),
  );
  it('uses the gamertag as the account name when no name is given', async () => {
    const service = TestBed.inject(AuthService);
    const create = spyOn(appwrite.account, 'create').and.resolveTo({} as any);
    spyOn(service, 'getLoggedInUser').and.resolveTo({
      $id: 'owner',
      email: 'test@example.com',
    } as any);
    spyOn(service, 'completeRegistration').and.resolveTo({} as any);
    await service.register('test@example.com', 'password123', '  ', 'player');
    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ name: 'player' }),
    );
    await service.register('test@example.com', 'password123', 'Ana', 'player');
    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ name: 'Ana' }),
    );
  });

  it('keeps only the stable error code from a rejected profile completion', async () => {
    const service = TestBed.inject(AuthService);
    spyOn(service, 'createJWT').and.resolveTo('jwt');
    spyOn(window, 'fetch').and.resolveTo(
      new Response(
        JSON.stringify({
          statusCode: 400,
          code: 'REGISTRATION_INVITE_INVALID',
          message: 'Código de convite inválido',
        }),
        { status: 400 },
      ),
    );
    await expectAsync(
      service.completeRegistration('player', 'bad'),
    ).toBeRejectedWith(
      jasmine.objectContaining({
        code: 400,
        type: 'REGISTRATION_INVITE_INVALID',
      }),
    );
  });
});
