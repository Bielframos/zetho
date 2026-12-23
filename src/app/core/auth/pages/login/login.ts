import { ContentIntentService } from '../../../acquisition/content-intent.service';
import { Component, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UiInput } from '../../../../shared/ui/input/input';
import { UiLoading } from '../../../../shared/ui/loading';
import { AuthStore } from '../../auth.store';
import { themeCampaignId } from '../../../themes/theme-campaign-route';
import { OAuthButtons } from '../../components/oauth-buttons';
import { navigateAfterSignIn } from '../../post-sign-in';

@Component({
  selector: 'app-login-page',
  imports: [UiInput, FormsModule, RouterLink, UiLoading, OAuthButtons],
  templateUrl: './login.html',
  host: {
    class: 'flex w-full flex-1',
  },
})
export class LoginPage {
  authStore = inject(AuthStore);
  router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  intent = inject(ContentIntentService);
  readonly campaignId = themeCampaignId(this.route.snapshot.queryParamMap.get('tema'));
  readonly founder = this.route.snapshot.queryParamMap.get('founder') === '1';

  email = '';
  password = '';
  isLoading = signal(false);
  result = signal<{ error?: boolean; message?: string }>({});

  async login(form: NgForm) {
    if (this.isLoading()) return;
    this.result.set({});
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);

    try {
      await this.authStore.login(this.email, this.password);
      await navigateAfterSignIn(
        this.router,
        this.intent,
        this.authStore.profile?.()?.fingerprint,
        {
          founder: this.founder,
          campaign: this.campaignId,
          club: this.route.snapshot.queryParamMap.get('clube'),
        },
      );
    } catch (e: any) {
      if (e?.code === 'profile_pending')
        // The account exists without a profile: finish it by choosing a gamertag.
        await this.router.navigate(['/entrar/gamertag']);
      else if (e.code === 401)
        this.result.set({
          error: true,
          message: 'Verifique o e-mail e senha inseridos.',
        });
      else if (e.code === 429)
        this.result.set({
          error: true,
          message:
            'Você realizou muitas tentativas em sequência. Para sua segurança, aguarde alguns minutos e tente novamente.',
        });
      else
        this.result.set({
          error: true,
          message: 'Ocorreu um erro ao efetuar o login.',
        });
    }

    this.isLoading.set(false);
  }
}
