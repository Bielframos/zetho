import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiComboboxOption } from '../../../../shared/ui/combobox/combobox';
import { UiLoading } from '../../../../shared/ui/loading';
import { AuthStore } from '../../../auth/auth.store';
import { GameplaySessionsRepository } from '../../gameplay-sessions.repository';
import { GameplaySession } from '../../gameplay-sessions.types';
import { CreateSessionModalComponent } from '../create-session-modal/create-session-modal';

const PAGE_SIZE = 5;

/**
 * Aba "Jogatinas" da página do jogo: próximas Jogatinas públicas do jogo e
 * atalho para criar uma já com o jogo escolhido. Carrega só no navegador.
 */
@Component({
  selector: 'app-game-sessions',
  standalone: true,
  imports: [RouterLink, UiLoading, CreateSessionModalComponent],
  template: `
    <section aria-labelledby="game-sessions-title">
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-6 p-4"
      >
        <div class="min-w-0">
          <h2 id="game-sessions-title" class="text-lg text-gray-12">
            Próximas Jogatinas
          </h2>
          <p class="text-sm text-gray-11">
            Partidas públicas marcadas para {{ gameName() }}.
          </p>
        </div>
        @if (authStore.isAuthenticated()) {
          <button
            type="button"
            class="ui-primary-btn shrink-0"
            (click)="isCreateOpen.set(true)"
          >
            <i class="ph ph-plus" aria-hidden="true"></i>
            Criar Jogatina
          </button>
        } @else {
          <a routerLink="/entrar" class="ui-secondary-btn shrink-0">
            <i class="ph ph-sign-in" aria-hidden="true"></i>
            Entre para criar
          </a>
        }
      </div>

      @if (loading()) {
        <div class="border-b border-gray-6">
          <ui-loading fallback="Carregando Jogatinas..." variant="subtle" />
        </div>
      } @else if (error()) {
        <div
          class="flex flex-col items-center gap-3 border-b border-gray-6 p-6 text-center"
          role="alert"
        >
          <p class="text-sm text-gray-11">
            Não foi possível carregar as Jogatinas deste jogo.
          </p>
          <button type="button" class="ui-secondary-btn" (click)="reload()">
            Tentar de novo
          </button>
        </div>
      } @else if (sessions().length) {
        <ul class="divide-y divide-gray-6 border-b border-gray-6">
          @for (session of sessions(); track session.$id) {
            <li>
              <a
                [routerLink]="['/jogatina', session.$id]"
                class="flex items-center gap-4 p-4 transition-colors hover:bg-gray-2/60 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-focus-ring"
              >
                <div
                  class="flex w-14 shrink-0 flex-col items-center rounded-lg border border-gray-6 py-1.5 text-center"
                  aria-hidden="true"
                >
                  <span class="text-xs uppercase text-blue-11">{{
                    weekday(session)
                  }}</span>
                  <span class="text-lg leading-tight text-gray-12 tabular-nums">{{
                    day(session)
                  }}</span>
                </div>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium text-gray-12">
                    {{ session.title }}
                  </p>
                  <p
                    class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-11"
                  >
                    <span>{{ fullDate(session) }} às {{ time(session) }}</span>
                    @if (session.host; as host) {
                      <span>por &#64;{{ host.gamertag }}</span>
                    }
                    <span
                      ><i class="ph ph-users-three" aria-hidden="true"></i>
                      {{ session.confirmedCount }}/{{ session.maxPlayers }}
                      <span class="sr-only">vagas preenchidas</span></span
                    >
                  </p>
                </div>
                @if (session.status === 'active') {
                  <span
                    class="shrink-0 rounded-full bg-blue-3 px-2 py-0.5 text-xs text-blue-11"
                    >Em andamento</span
                  >
                } @else if (session.confirmedCount >= session.maxPlayers) {
                  <span
                    class="shrink-0 rounded-full bg-gray-3 px-2 py-0.5 text-xs text-gray-11"
                    >Lotada</span
                  >
                }
                <i
                  class="ph ph-caret-right shrink-0 text-gray-10"
                  aria-hidden="true"
                ></i>
              </a>
            </li>
          }
        </ul>
        @if (hasMore()) {
          <div class="flex justify-center border-b border-gray-6 p-4">
            <button
              type="button"
              class="ui-secondary-btn min-w-40"
              [disabled]="loadingMore()"
              (click)="loadMore()"
            >
              @if (loadingMore()) {
                <i class="ph ph-spinner animate-spin" aria-hidden="true"></i>
                Carregando
              } @else {
                Ver mais Jogatinas
              }
            </button>
          </div>
        }
      } @else {
        <p class="border-b border-gray-6 p-6 text-center text-sm text-gray-11">
          Nenhuma Jogatina pública marcada para este jogo.
          @if (authStore.isAuthenticated()) {
            Que tal criar a primeira?
          }
        </p>
      }
    </section>

    @if (authStore.isAuthenticated()) {
      <app-create-session-modal
        [(isOpen)]="isCreateOpen"
        [presetGame]="presetGame()"
        (created)="reload()"
      />
    }
  `,
})
export class GameSessionsComponent {
  private repository = inject(GameplaySessionsRepository);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  authStore = inject(AuthStore);

  gameId = input.required<string>();
  gameName = input.required<string>();
  gameCoverUrl = input<string | null | undefined>(null);

  readonly sessions = signal<GameplaySession[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly error = signal(false);
  readonly hasMore = signal(false);
  readonly isCreateOpen = signal(false);
  readonly presetGame = computed<UiComboboxOption>(() => ({
    id: this.gameId(),
    label: this.gameName(),
    imageUrl: this.gameCoverUrl() ?? undefined,
    imageShape: 'cover',
  }));

  private page = 0;
  /** Invalida respostas de outro jogo ou de um recarregamento anterior. */
  private generation = 0;

  constructor() {
    effect(() => {
      const gameId = this.gameId();
      this.authStore.isAuthenticated();
      if (!this.isBrowser || !gameId) return;
      untracked(() => void this.reload());
    });
  }

  async reload() {
    const generation = ++this.generation;
    const gameId = this.gameId();
    this.loading.set(true);
    this.loadingMore.set(false);
    this.error.set(false);
    try {
      const result = await this.repository.getPublicUpcomingSessions({
        gameId,
        page: 1,
        limit: PAGE_SIZE,
      });
      if (generation !== this.generation) return;
      this.page = 1;
      this.sessions.set(result.rows);
      this.hasMore.set(result.hasMore);
    } catch {
      if (generation !== this.generation) return;
      this.sessions.set([]);
      this.hasMore.set(false);
      this.error.set(true);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async loadMore() {
    if (this.loading() || this.loadingMore() || !this.hasMore()) return;
    const generation = this.generation;
    this.loadingMore.set(true);
    try {
      const result = await this.repository.getPublicUpcomingSessions({
        gameId: this.gameId(),
        page: this.page + 1,
        limit: PAGE_SIZE,
      });
      if (generation !== this.generation) return;
      this.page += 1;
      this.sessions.update((rows) => {
        const known = new Set(rows.map((row) => row.$id));
        return [...rows, ...result.rows.filter((row) => !known.has(row.$id))];
      });
      this.hasMore.set(result.hasMore);
    } catch {
      // Mantém o que já foi carregado; o botão continua disponível.
    } finally {
      if (generation === this.generation) this.loadingMore.set(false);
    }
  }

  weekday(session: GameplaySession) {
    return new Date(session.scheduledAt)
      .toLocaleDateString('pt-BR', { weekday: 'short' })
      .replace('.', '');
  }

  day(session: GameplaySession) {
    return new Date(session.scheduledAt).toLocaleDateString('pt-BR', {
      day: '2-digit',
    });
  }

  fullDate(session: GameplaySession) {
    return new Date(session.scheduledAt).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
    });
  }

  time(session: GameplaySession) {
    return new Date(session.scheduledAt).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
