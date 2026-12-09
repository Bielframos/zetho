import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import { UiCheckbox } from '../../../../shared/ui/checkbox';
import { DOCUMENT } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UiInput } from '../../../../shared/ui/input/input';
import { UiLoading } from '../../../../shared/ui/loading';
import { AuthStore } from '../../auth.store';
import { UserProfileService } from '../../../userProfiles/userProfile.service';
import { appwrite } from '../../../../shared/infra/appwrite/appwrite.client';
import { environment } from '../../../../../environments/environment';
import { themeCampaignId } from '../../../themes/theme-campaign-route';
import { GamertagHelp } from '../../components/gamertag-help';
import { OAuthButtons } from '../../components/oauth-buttons';
import {
  RegisterError,
  RegisterField,
  registerErrorFor,
} from './register-errors';

interface InviterPreview {
  gamertag: string;
  avatarUrl: string | null;
  totalsCompleted: number;
}
import {
  gamertagAsyncValidator,
  gamertagFormatValidator,
  nameValidator,
} from '../../../../utils/validators';

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [
    UiFounderBadge,
    UiCheckbox,
    UiInput,
    ReactiveFormsModule,
    RouterLink,
    UiLoading,
    GamertagHelp,
    OAuthButtons,
  ],
  templateUrl: './register.html',
  host: {
    class: 'flex w-full flex-1',
  },
})
export class RegisterPage {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private authStore = inject(AuthStore);
  private profileService = inject(UserProfileService);
  private document = inject(DOCUMENT);
  readonly campaignId = themeCampaignId(this.route.snapshot.queryParamMap.get('tema'));

  isSubmitting = signal(false);
  inviteExpanded = signal(false);
  inviter = signal<InviterPreview | null>(null);
  submitError = signal<RegisterError | null>(null);

  constructor() {
    const code = this.route.snapshot.queryParamMap.get('invite');
    if (code) {
      this.inviteExpanded.set(true);
      this.form.controls.inviteCode.setValue(code);
      void this.loadInviter(code);
    }
  }

  private async loadInviter(code: string) {
    try {
      const url = new URL(
        `profile/invite/${encodeURIComponent(code)}`,
        environment.zethoApiEndpoint,
      );
      const response = await fetch(url.toString());
      if (!response.ok) return;
      const data = (await response.json()) as InviterPreview | null;
      if (data?.gamertag) this.inviter.set(data);
    } catch {
      // silencioso — o convite ainda funciona sem o preview
    }
  }

  inviterAvatar(person: InviterPreview) {
    if (person.avatarUrl) return person.avatarUrl;
    return appwrite.avatars.getInitials({
      name: person.gamertag,
      width: 96,
      height: 96,
      background: '3e63dd',
    });
  }

  form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [nameValidator],
    }),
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
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
    profileSharingAllowed: new FormControl(false, { nonNullable: true }),
    inviteCode: new FormControl('', {
      nonNullable: true,
    }),
  });

  async submit() {
    if (this.isSubmitting() || this.form.pending) return;
    this.submitError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.isSubmitting.set(true);

    try {
      const { email, password, name, gamertag, inviteCode, profileSharingAllowed } =
        this.form.getRawValue();
      await this.authStore.register(
        email,
        password,
        name,
        gamertag,
        inviteCode || undefined,
        profileSharingAllowed,
      );
      if (this.campaignId) {
        await this.router.navigate(['/comecar'], { queryParams: { tema: this.campaignId } });
      } else {
        await this.router.navigate(['/comecar']);
      }
    } catch (e) {
      this.showError(registerErrorFor(e));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  /** Mensagem de servidor ligada ao campo; some assim que o campo é editado. */
  serverError(field: RegisterField): string | null {
    const error = this.form.controls[field].errors?.['server'];
    return typeof error === 'string' ? error : null;
  }

  private showError(error: RegisterError) {
    this.submitError.set(error);
    if (!error.field) return;
    if (error.field === 'inviteCode') this.inviteExpanded.set(true);
    const control = this.form.controls[error.field];
    control.setErrors({ ...(control.errors ?? {}), server: error.message });
    control.markAsTouched();
    this.focusFirstInvalid();
  }

  private focusFirstInvalid() {
    // Runs after the next render, when the invalid state is in the DOM.
    setTimeout(() =>
      this.document
        .querySelector<HTMLElement>(
          'app-register-page input[aria-invalid="true"]',
        )
        ?.focus(),
    );
  }

  get gamertag() {
    return this.form.controls.gamertag;
  }
}
