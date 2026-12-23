import { isPlatformBrowser, Location } from '@angular/common';
import { Component, inject, PLATFORM_ID, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContentIntentService } from '../../../acquisition/content-intent.service';
import { UiLoading } from '../../../../shared/ui/loading';
import { safeSessionStorage } from '../../../../utils/platform-storage';
import { AuthStore } from '../../auth.store';
import {
  consumeOAuthFlow,
  OAUTH_PROVIDER_INFO,
  savePendingOAuthProfile,
} from '../../oauth';
import { navigateAfterSignIn } from '../../post-sign-in';

/** Volta do provedor social: troca o token por uma sessão e segue o fluxo. */
@Component({
  selector: 'app-oauth-callback-page',
  imports: [UiLoading, RouterLink],
  host: { class: 'flex w-full flex-1' },
  template: `
    <main class="w-full">
      <section
        class="mx-auto w-full max-w-[400px]"
        aria-labelledby="oauth-title"
      >
        @if (error()) {
        <h1 id="oauth-title" class="text-2xl tracking-tight">
          Não foi possível entrar
        </h1>
        <p role="alert" class="mt-3 text-sm leading-6 text-gray-11">
          {{ error() }}
        </p>
        <a routerLink="/entrar" class="ui-primary-btn mt-6 min-h-11 rounded-lg"
          >Voltar para a entrada</a
        >
        } @else {
        <h1 id="oauth-title" class="sr-only">Entrando no Zetho</h1>
        <ui-loading fallback="Entrando…" />
        }
      </section>
    </main>
  `,
})
export class OAuthCallbackPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private authStore = inject(AuthStore);
  private intent = inject(ContentIntentService);
  readonly error = signal('');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const params = this.route.snapshot.queryParamMap;
    const userId = params.get('userId');
    const secret = params.get('secret');
    const state = params.get('state');
    // The one-time secret never stays in the address bar or in history.
    this.location.replaceState('/entrar/oauth');
    void this.finish(userId, secret, state);
  }

  async finish(userId: string | null, secret: string | null, state: string | null) {
    // Only a flow started in this tab is accepted: a link sent by someone else
    // cannot sign this browser into another account.
    const flow = consumeOAuthFlow(safeSessionStorage, state);
    if (!flow || !userId || !secret) {
      this.error.set(
        'Este link de entrada não é mais válido. Comece de novo pela tela de entrada.',
      );
      return;
    }
    try {
      const result = await this.authStore.signInWithOAuth(userId, secret);
      if (result === 'needs-profile') {
        savePendingOAuthProfile(safeSessionStorage, {
          userId,
          provider: flow.provider,
          campaign: flow.campaign,
          invite: flow.invite,
        });
        await this.router.navigate(['/entrar/gamertag'], { replaceUrl: true });
        return;
      }
      await navigateAfterSignIn(
        this.router,
        this.intent,
        this.authStore.profile()?.fingerprint,
        { founder: flow.founder, campaign: flow.campaign, club: flow.club, replaceUrl: true },
      );
    } catch {
      this.error.set(
        `Não foi possível entrar com ${OAUTH_PROVIDER_INFO[flow.provider].label}. Tente novamente ou use e-mail e senha.`,
      );
    }
  }
}
