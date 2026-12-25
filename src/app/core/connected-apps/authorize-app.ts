import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UiLoading } from '../../shared/ui/loading';
import { ShaderBackground } from '../../shared/ui/shader-background';
import { UiZethoIcon } from '../../shared/ui/zetho-icon';
import { AuthStore } from '../auth/auth.store';
import { AppScope, ConnectedAppsService } from './connected-apps.service';
import { readAuthorizationParams, savePendingAuthorization } from './pending-authorization';

const APP_ICONS: Record<string, string> = {
  ChatGPT: 'ph-open-ai-logo',
  Codex: 'ph-terminal-window',
  Claude: 'ph-chat-circle',
  'Claude Code': 'ph-terminal-window',
};
const SCOPE_LOOKS: Record<string, { icon: string; tone: string }> = {
  'zetho:read': { icon: 'ph-eye', tone: 'bg-blue-3 text-blue-11' },
  'zetho:write': { icon: 'ph-pencil-simple', tone: 'bg-blue-3 text-blue-11' },
  'zetho:admin': { icon: 'ph-shield-star', tone: 'bg-warning-bg text-warning' },
};

/** Consentimento: um aplicativo pede acesso à conta de quem está logado. */
@Component({
  selector: 'app-authorize-app-page',
  imports: [RouterLink, UiLoading, UiZethoIcon, ShaderBackground],
  host: { class: 'flex w-full flex-1' },
  styles: `
    /* Mesmo fundo e painel da entrada, parados: aqui a atenção é da decisão. */
    ui-shader-background {
      z-index: -1;
      mask-image: none;
    }
    .panel {
      border: 1px solid var(--gray-6);
      background: var(--gray-1);
      box-shadow: 0 20px 70px rgb(0 0 0 / 0.12);
    }
    .link {
      width: 44px;
      height: 4px;
      background: repeating-linear-gradient(90deg, var(--blue-9) 0 4px, transparent 4px 8px);
    }
  `,
  template: `
    <main class="relative isolate flex w-full items-center justify-center overflow-clip px-4 py-10 sm:py-16">
      @defer (on idle) {
        <ui-shader-background [paused]="true" />
      }
      <section
        class="panel w-full max-w-[440px] rounded-xl px-5 py-8 sm:px-8"
        aria-labelledby="authorize-title"
      >
        @if (error(); as problem) {
          <div class="text-center">
            <i class="ph ph-plugs text-[40px] text-gray-10" aria-hidden="true"></i>
            <h1 id="authorize-title" class="mt-4 text-2xl tracking-tight">Não foi possível conectar</h1>
            <p role="alert" class="mt-3 text-sm leading-6 text-gray-11">{{ problem.message }}</p>
            @if (problem.retry) {
              <button type="button" class="ui-primary-btn mt-6 min-h-11 w-full rounded-lg" (click)="load()">
                Tentar novamente
              </button>
            } @else {
              <a routerLink="/feed" class="ui-secondary-btn mt-6 min-h-11 w-full rounded-lg">Ir para o feed</a>
            }
          </div>
        } @else if (request()) {
          @let app = request()!;
          <header class="flex flex-col items-center text-center">
            <div class="flex items-center gap-3" aria-hidden="true">
              <span class="flex size-14 items-center justify-center rounded-xl border border-gray-6 bg-gray-2">
                <i [class]="'ph ' + appIcon(app.client) + ' text-[28px]'"></i>
              </span>
              <span class="link"></span>
              <span class="flex size-14 items-center justify-center rounded-xl bg-blue-9 text-white">
                <ui-zetho-icon class="[&_svg]:size-7" />
              </span>
            </div>
            <h1 id="authorize-title" class="mt-6 text-2xl tracking-tight">Conectar {{ app.client }} ao Zetho</h1>
            @if (auth.profile(); as profile) {
              <p class="mt-3 inline-flex max-w-full items-center gap-2 text-sm text-gray-11">
                <img [src]="auth.avatarUrl()" alt="" class="size-6 shrink-0 rounded-full object-cover" />
                <span class="min-w-0 truncate">
                  Você está como <strong class="font-medium text-gray-12">&#64;{{ profile.gamertag }}</strong>
                </span>
              </p>
            }
          </header>

          <h2 class="mt-8 text-sm text-gray-11">O {{ app.client }} poderá:</h2>
          <ul class="mt-4 flex flex-col gap-4">
            @for (scope of app.scopes; track scope.id) {
              @let look = scopeLook(scope.id);
              <li class="flex items-center gap-3 text-sm leading-6">
                <span [class]="'flex size-10 shrink-0 items-center justify-center rounded-lg ' + look.tone">
                  <i [class]="'ph ' + look.icon" aria-hidden="true"></i>
                </span>
                <span>{{ scope.label }}</span>
              </li>
            }
          </ul>

          <div class="mt-8 flex flex-col gap-2" [attr.aria-busy]="sending()">
            <button
              type="button"
              class="ui-primary-btn min-h-12 w-full rounded-lg"
              [disabled]="sending()"
              (click)="decide(true)"
            >
              @if (sending()) { <ui-loading [inline]="true" size="sm" /> }
              Autorizar
            </button>
            <button
              type="button"
              class="ui-ghost-btn min-h-11 w-full rounded-lg"
              [disabled]="sending()"
              (click)="decide(false)"
            >
              Cancelar
            </button>
          </div>
          <p class="mt-6 border-t border-gray-4 pt-5 text-center text-xs leading-5 text-gray-10">
            Você volta para <span class="text-gray-12">{{ app.redirectHost }}</span>.
            Desconecte quando quiser em Minha conta, na aba Privacidade.
          </p>
        } @else {
          <h1 id="authorize-title" class="sr-only">Conectar aplicativo</h1>
          <div class="flex min-h-80 items-center justify-center">
            <ui-loading fallback="Carregando…" />
          </div>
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

  protected appIcon(client: string) {
    return APP_ICONS[client] ?? 'ph-plugs-connected';
  }

  protected scopeLook(id: string) {
    return SCOPE_LOOKS[id] ?? { icon: 'ph-check', tone: 'bg-gray-3 text-gray-11' };
  }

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
