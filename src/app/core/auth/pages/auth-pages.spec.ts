import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, NgForm } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { AuthStore } from '../auth.store';
import { UserProfileService } from '../../userProfiles/userProfile.service';
import { LoginPage } from './login/login';
import { RegisterPage } from './register/register';
import { registerErrorFor } from './register/register-errors';

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('Entry forms', () => {
  let auth: jasmine.SpyObj<AuthStore>;
  let profiles: jasmine.SpyObj<UserProfileService>;

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthStore>('AuthStore', ['login', 'register']);
    profiles = jasmine.createSpyObj<UserProfileService>('Profiles', [
      'isValidGamertag',
    ]);
    profiles.isValidGamertag.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: auth },
        { provide: UserProfileService, useValue: profiles },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate').and.resolveTo(true),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
  });

  it('registers with only gamertag, e-mail and password', async () => {
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    expect(Object.keys(page.form.controls)).not.toContain('confirmPassword');
    page.form.controls.gamertag.setValue('ana');
    page.form.controls.email.setValue('ana@example.com');
    page.form.controls.password.setValue('password123');
    await settle();
    expect(page.form.valid).toBeTrue();
    auth.register.and.resolveTo();
    await page.submit();
    expect(auth.register).toHaveBeenCalledOnceWith(
      'ana@example.com',
      'password123',
      '',
      'ana',
      undefined,
      false,
    );
  });

  it('keeps the optional name validated only when filled', () => {
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    const name = page.form.controls.name;
    expect(name.valid).toBeTrue();
    name.setValue('Ana 123');
    expect(name.hasError('invalidName')).toBeTrue();
    name.setValue('Ana Silva');
    expect(name.valid).toBeTrue();
  });

  it('prefills and opens the invitation that came in the link', () => {
    const fetchSpy = spyOn(window, 'fetch').and.resolveTo(
      new Response('null', { status: 200 }),
    );
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { queryParamMap: convertToParamMap({ invite: 'abc123' }) },
      },
    });
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    expect(page.inviteExpanded()).toBeTrue();
    expect(page.form.controls.inviteCode.value).toBe('abc123');
    expect(String(fetchSpy.calls.mostRecent().args[0])).toContain(
      'profile/invite/abc123',
    );
  });

  it('points a rejected invitation to its field until it is edited', async () => {
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    page.form.controls.gamertag.setValue('ana');
    page.form.controls.email.setValue('ana@example.com');
    page.form.controls.password.setValue('password123');
    page.form.controls.inviteCode.setValue('wrong');
    await settle();
    auth.register.and.rejectWith({
      code: 400,
      type: 'REGISTRATION_INVITE_INVALID',
    });
    await page.submit();
    expect(page.inviteExpanded()).toBeTrue();
    expect(page.serverError('inviteCode')).toContain('não é válido');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    page.form.controls.inviteCode.setValue('');
    expect(page.serverError('inviteCode')).toBeNull();
    expect(page.form.valid).toBeTrue();
  });

  it('offers sign in when the e-mail already has an account', async () => {
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    page.form.controls.gamertag.setValue('ana');
    page.form.controls.email.setValue('ana@example.com');
    page.form.controls.password.setValue('password123');
    await settle();
    auth.register.and.rejectWith({
      code: 401,
      type: 'user_invalid_credentials',
    });
    await page.submit();
    expect(page.submitError()?.existingAccount).toBeTrue();
    expect(page.submitError()?.field).toBeUndefined();
  });

  it('waits for gamertag validation before registering and preserves invitations', async () => {
    let resolveAvailability!: (available: boolean) => void;
    const availability = new Promise<boolean>((resolve) => {
      resolveAvailability = resolve;
    });
    profiles.isValidGamertag.and.returnValue(availability);
    const page = TestBed.runInInjectionContext(() => new RegisterPage());
    page.form.setValue({
      name: 'Ana Silva',
      gamertag: 'ana',
      email: 'ana@example.com',
      password: 'password123',
      inviteCode: 'my-invite',
      profileSharingAllowed: false,
    });
    expect(page.form.pending).toBeTrue();
    await page.submit();
    expect(auth.register).not.toHaveBeenCalled();
    resolveAvailability(true);
    await availability;
    expect(page.form.valid).toBeTrue();
    auth.register.and.resolveTo();
    await page.submit();
    expect(auth.register).toHaveBeenCalledOnceWith(
      'ana@example.com',
      'password123',
      'Ana Silva',
      'ana',
      'my-invite',
      false,
    );
    page.form.controls.profileSharingAllowed.setValue(true);
    await page.submit();
    expect(auth.register.calls.mostRecent().args[5]).toBeTrue();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/comecar']);
  });

  it('marks invalid login fields as touched without sending credentials', async () => {
    const page = TestBed.runInInjectionContext(() => new LoginPage());
    const control = new FormGroup({ email: new FormControl('') });
    page.result.set({ message: 'Erro anterior' });
    await page.login({ invalid: true, control } as unknown as NgForm);
    expect(control.controls.email.touched).toBeTrue();
    expect(auth.login).not.toHaveBeenCalled();
    expect(page.result().message).toBeUndefined();
  });

  it('prevents duplicate login requests while a submission is in progress', async () => {
    let finish!: () => void;
    auth.login.and.returnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const page = TestBed.runInInjectionContext(() => new LoginPage());
    page.email = 'ana@example.com';
    page.password = 'password123';
    const validForm = { invalid: false } as NgForm;
    const request = page.login(validForm);
    await page.login(validForm);
    expect(auth.login).toHaveBeenCalledTimes(1);
    finish();
    await request;
    expect(page.isLoading()).toBeFalse();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/feed']);
  });
});

describe('Registration error messages', () => {
  it('maps each known failure to the field that needs fixing', () => {
    expect(registerErrorFor({ type: 'REGISTRATION_INVITE_SELF' }).field).toBe(
      'inviteCode',
    );
    expect(
      registerErrorFor({ type: 'REGISTRATION_GAMERTAG_INVALID' }).field,
    ).toBe('gamertag');
    expect(
      registerErrorFor({
        type: 'general_argument_invalid',
        message: 'Invalid `password` param: Password must be...',
      }).field,
    ).toBe('password');
    expect(
      registerErrorFor({
        type: 'general_argument_invalid',
        message: 'Invalid `email` param: Value must be a valid email address',
      }).field,
    ).toBe('email');
    expect(registerErrorFor({ type: 'password_personal_data' }).field).toBe(
      'password',
    );
  });

  it('uses form-level messages for rate limits and unknown failures without echoing server text', () => {
    expect(registerErrorFor({ code: 429 }).message).toContain(
      'Muitas tentativas',
    );
    const unknown = registerErrorFor({ code: 500, message: 'stack trace' });
    expect(unknown.field).toBeUndefined();
    expect(unknown.message).not.toContain('stack trace');
    expect(registerErrorFor(new TypeError('Failed to fetch')).message).toContain(
      'Verifique sua conexão',
    );
  });
});
