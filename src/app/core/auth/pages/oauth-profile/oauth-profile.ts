import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { UiCheckbox } from '../../../../shared/ui/checkbox';
import { UiInput } from '../../../../shared/ui/input/input';
import { UiLoading } from '../../../../shared/ui/loading';
import {
  gamertagAsyncValidator,
  gamertagFormatValidator,
} from '../../../../utils/validators';
import { safeSessionStorage } from '../../../../utils/platform-storage';
import { UserProfileService } from '../../../userProfiles/userProfile.service';
import { AuthStore } from '../../auth.store';
import { GamertagHelp } from '../../components/gamertag-help';
import { OAUTH_PROVIDER_INFO, readPendingOAuthProfile } from '../../oauth';
import {
  RegisterError,
  registerErrorFor,
} from '../register/register-errors';

/**
 * Último passo de quem entrou sem perfil (login social ou cadastro
 * interrompido): escolher a gamertag, sem senha, e seguir para o onboarding.
 */
@Component({
  selector: 'app-oauth-profile-page',
  imports: [
    ReactiveFormsModule,
    UiCheckbox,
    UiInput,
    UiLoading,
    GamertagHelp,
  ],
  templateUrl: './oauth-profile.html',
  host: { class: 'flex w-full flex-1' },
})
export class OAuthProfilePage {
  private router = inject(Router);
  private document = inject(DOCUMENT);
  private profileService = inject(UserProfileService);
  readonly authStore = inject(AuthStore);

  readonly context = computed(() =>
    readPendingOAuthProfile(
      safeSessionStorage,
      this.authStore.pendingAccount()?.$id,
    ),
  );
  readonly providerLabel = computed(() => {
    const provider = this.context()?.provider;
    return provider ? OAUTH_PROVIDER_INFO[provider].label : null;
  });
  isSubmitting = signal(false);
  submitError = signal<RegisterError | null>(null);
  inviteExpanded = signal(!!this.context()?.invite);

  form = new FormGroup({
    gamertag: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(3),
        gamertagFormatValidator,
      ],
      asyncValidators: [gamertagAsyncValidator(this.profileService)],
      updateOn: 'blur',
    }),
    inviteCode: new FormControl(this.context()?.invite ?? '', {
      nonNullable: true,
    }),
    profileSharingAllowed: new FormControl(false, { nonNullable: true }),
  });

  get gamertag() {
    return this.form.controls.gamertag;
  }

  serverError(field: 'gamertag' | 'inviteCode'): string | null {
    const error = this.form.controls[field].errors?.['server'];
    return typeof error === 'string' ? error : null;
  }

  async submit() {
    if (this.isSubmitting() || this.form.pending) return;
    this.submitError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    this.isSubmitting.set(true);
    const context = this.context();
    try {
      const { gamertag, inviteCode, profileSharingAllowed } =
        this.form.getRawValue();
      await this.authStore.completePendingRegistration(
        gamertag,
        inviteCode.trim() || undefined,
        profileSharingAllowed,
        context?.provider,
      );
      if (!this.authStore.profile()) return;
      await this.router.navigate(
        ['/comecar'],
        context?.campaign
          ? { queryParams: { tema: context.campaign }, replaceUrl: true }
          : { replaceUrl: true },
      );
    } catch (e) {
      this.showError(registerErrorFor(e));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async useAnotherAccount() {
    if (this.isSubmitting()) return;
    await this.authStore.logout();
    await this.router.navigate(['/entrar'], { replaceUrl: true });
  }

  private showError(error: RegisterError) {
    const field =
      error.field === 'gamertag' || error.field === 'inviteCode'
        ? error.field
        : undefined;
    this.submitError.set({ message: error.message, field });
    if (!field) return;
    if (field === 'inviteCode') this.inviteExpanded.set(true);
    const control = this.form.controls[field];
    control.setErrors({ ...(control.errors ?? {}), server: error.message });
    control.markAsTouched();
    this.focusFirstInvalid();
  }

  private focusFirstInvalid() {
    setTimeout(() =>
      this.document
        .querySelector<HTMLElement>(
          'app-oauth-profile-page input[aria-invalid="true"]',
        )
        ?.focus(),
    );
  }
}
