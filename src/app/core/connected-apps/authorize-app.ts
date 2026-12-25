import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UiLoading } from '../../shared/ui/loading';
import { AuthStore } from '../auth/auth.store';
import { AppScope, ConnectedAppsService } from './connected-apps.service';
import { readAuthorizationParams, savePendingAuthorization } from './pending-authorization';

/** Consentimento: um aplicativo pede acesso à conta de quem está logado. */
@Component({
  selector: 'app-authorize-app-page',
  imports: [RouterLink, UiLoading],
  host: { class: 'flex w-full flex-1' },
  template: `
    <main class="w-full px-5 py-12 sm:py-20">
      <section class="mx-auto w-full max-w-[400px]" aria-labelledby="authorize-title">
        @if (error(); as problem) {
          <h1 id="authorize-title" class="text-2xl tracking-tight">Não foi possível conectar</h1>
          <p role="alert" class="mt-3 text-sm leading-6 text-gray-11">{{ problem.message }}</p>
          @if (problem.retry) {
            <button type="button" class="ui-primary-btn mt-6 min-h-11 rounded-lg" (click)="load()">
              Tentar novamente
            </button>
          } @else {
            <a routerLink="/feed" class="ui-secondary-btn mt-6 min-h-11 rounded-lg">Ir para o feed</a>
          }
        } @else if (request()) {
          @let app = request()!;
          <h1 id="authorize-title" class="text-2xl tracking-tight">Conectar {{ app.client }}</h1>
          <p class="mt-2 text-sm leading-6 text-gray-11">
            Conta: <strong class="font-medium text-gray-12">&#64;{{ auth.profile()?.gamertag }}</strong>
          </p>

          <h2 class="mt-8 text-sm text-gray-11">O {{ app.client }} poderá:</h2>
          <ul class="mt-2 divide-y divide-gray-6 border-y border-gray-6">
            @for (scope of app.scopes; track scope.id) {
              <li class="flex gap-3 py-3 text-sm leading-6">
                <i class="ph ph-check text-blue-11" aria-hidden="true"></i>
                <span>{{ scope.label }}</span>
              </li>
            }
          </ul>
          <p class="mt-3 text-xs leading-5 text-gray-10">
            Você volta para {{ app.redirectHost }}. Para desconectar depois, abra Minha conta, em Privacidade.
          </p>

          <div class="mt-8 flex flex-col gap-3" [attr.aria-busy]="sending()">
            <button
              type="button"
              class="ui-primary-btn min-h-11 w-full rounded-lg"
              [disabled]="sending()"
              (click)="decide(true)"
            >
              @if (sending()) { <ui-loading [inline]="true" size="sm" /> }
              Autorizar
            </button>
            <button
              type="button"
              class="ui-secondary-btn min-h-11 w-full justify-center rounded-lg"
              [disabled]="sending()"
              (click)="decide(false)"
            >
              Cancelar
            </button>
          </div>
        } @else {
          <h1 id="authorize-title" class="sr-only">Conectar aplicativo</h1>
          <ui-loading fallback="Carregando…" />
        }
      </section>
    </main>
  `,
})
export class AuthorizeAppPage {
  protected readonly auth = inject(AuthStore);
  private readonly apps = inject(ConnectedAppsService);
  private readonly router = inject(Router);
  private readonly params = readAuthorizationParams(inject(ActivatedRoute).snapshot.queryParamMap);

  protected readonly request = signal<{
    client: string;
    redirectHost: string;
    scopes: AppScope[];
  } | null>(null);
  protected readonly error = signal<{ message: string; retry: boolean } | null>(null);
  protected readonly sending = signal(false);

  constructor() {
    void this.load();
  }

  async load() {
    this.error.set(null);
    this.request.set(null);
    await this.auth.ready;
    if (!this.auth.isAuthenticated()) {
      savePendingAuthorization(this.params);
      await this.router.navigateByUrl(this.auth.pendingAccount() ? '/entrar/gamertag' : '/entrar', {
        replaceUrl: true,
      });
      return;
    }
    try {
      const preview = await this.apps.preview(this.params);
      if ('redirectTo' in preview) this.apps.leaveTo(preview.redirectTo);
      else this.request.set(preview);
    } catch (error) {
      this.fail(error);
    }
  }

  async decide(approve: boolean) {
    if (this.sending()) return;
    this.sending.set(true);
    try {
      const { redirectTo } = await this.apps.decide(this.params, approve);
      // Segue bloqueado até o navegador sair da página: o pedido já foi usado.
      this.apps.leaveTo(redirectTo);
    } catch (error) {
      this.sending.set(false);
      this.fail(error);
    }
  }

  private fail(error: unknown) {
    const invalid = (error as { status?: number } | null)?.status === 400;
    this.error.set(
      invalid
        ? {
            message:
              'O Zetho não reconhece o aplicativo que fez este pedido. Nenhum acesso foi concedido.',
            retry: false,
          }
        : { message: 'O Zetho não respondeu. Confira sua conexão e tente de novo.', retry: true },
    );
  }
}
