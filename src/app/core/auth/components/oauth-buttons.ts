import { Component, inject, input, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { UiLoading } from '../../../shared/ui/loading';
import { environment } from '../../../../environments/environment';
import { safeSessionStorage } from '../../../utils/platform-storage';
import { AuthService } from '../auth.service';
import {
  beginOAuthFlow,
  ENABLED_OAUTH_PROVIDERS,
  OAUTH_PROVIDER_INFO,
  OAuthProviderId,
} from '../oauth';

/** Botões de login social; sem provedores configurados, não renderiza nada. */
@Component({
  selector: 'app-oauth-buttons',
  imports: [UiLoading],
  template: `
    @if (providers.length) {
    <div class="flex flex-col gap-3">
      @for (provider of providers; track provider) {
      <button
        type="button"
        class="ui-secondary-btn min-h-11 w-full rounded-lg"
        [disabled]="!!starting()"
        (click)="start(provider)"
      >
        @if (starting() === provider) {
        <ui-loading [inline]="true" size="sm" />
        } @else {
        <i class="ph {{ info[provider].icon }}" aria-hidden="true"></i>
        }
        Continuar com {{ info[provider].label }}
      </button>
      } @if (error()) {
      <p
        role="alert"
        class="rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger"
      >
        {{ error() }}
      </p>
      }
    </div>
    <div class="my-6 flex items-center gap-3 text-xs text-gray-11">
      <span class="h-px flex-1 bg-gray-6" aria-hidden="true"></span>
      ou com e-mail
      <span class="h-px flex-1 bg-gray-6" aria-hidden="true"></span>
    </div>
    }
  `,
})
export class OAuthButtons {
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  /** Página de origem, para onde o Appwrite devolve em caso de falha. */
  readonly origin = input.required<'/entrar' | '/registrar'>();
  readonly founder = input(false);
  readonly campaign = input<string | null>(null);
  readonly invite = input<string | null>(null);

  readonly providers = inject(ENABLED_OAUTH_PROVIDERS);
  readonly info = OAUTH_PROVIDER_INFO;
  readonly starting = signal<OAuthProviderId | null>(null);
  // Appwrite returns here with `oauth=erro` when the provider step fails or is cancelled.
  readonly error = signal(
    this.providers.length &&
      this.route.snapshot.queryParamMap.get('oauth') === 'erro'
      ? 'Não foi possível entrar com a conta escolhida. Tente novamente ou use e-mail e senha.'
      : '',
  );

  start(provider: OAuthProviderId) {
    if (this.starting()) return;
    this.error.set('');
    const flow = beginOAuthFlow(safeSessionStorage, {
      provider,
      founder: this.founder(),
      club: this.route.snapshot.queryParamMap.get('clube'),
      campaign: this.campaign(),
      invite: this.invite(),
    });
    if (!flow) {
      this.error.set(
        'Seu navegador bloqueou o armazenamento desta página, necessário para entrar com outra conta. Use e-mail e senha.',
      );
      return;
    }
    this.starting.set(provider);
    // Back/forward cache can restore this page after leaving: re-enable buttons.
    setTimeout(() => this.starting.set(null), 15000);
    try {
      const success = new URL('/entrar/oauth', environment.appUrl);
      success.searchParams.set('state', flow.state);
      const failure = new URL(this.origin(), environment.appUrl);
      failure.searchParams.set('oauth', 'erro');
      if (flow.campaign) failure.searchParams.set('tema', flow.campaign);
      if (flow.club) failure.searchParams.set('clube', flow.club);
      if (this.founder()) failure.searchParams.set('founder', '1');
      this.auth.startOAuth(provider, success.toString(), failure.toString());
    } catch {
      this.starting.set(null);
      this.error.set(
        `Não foi possível abrir o login com ${this.info[provider].label}. Tente novamente ou use e-mail e senha.`,
      );
    }
  }
}
