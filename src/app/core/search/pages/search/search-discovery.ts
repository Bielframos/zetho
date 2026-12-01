import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  effect,
  inject,
  input,
  output,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiGameCard } from '../../../../shared/ui/game-card/game-card';
import type { GameRow, GameWithEntry } from '../../../../types';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { ZStatsService } from '../../../zStats/zStats.service';
import { RecentSearchesStore } from '../../recent-searches.store';

type SectionState = 'idle' | 'loading' | 'ready' | 'error';

export const TRENDING_GAMES_LIMIT = 8;
export const UPCOMING_GAMES_LIMIT = 4;

/**
 * Estado inicial da busca: buscas recentes do dispositivo e, para jogos, as
 * vitrines "Em alta" e "Mais aguardados". As vitrines só carregam no navegador
 * e uma vez por visita à página.
 */
@Component({
  selector: 'app-search-discovery',
  standalone: true,
  imports: [UiGameCard, RouterLink],
  host: { class: 'block' },
  template: `
    @if (recent.items().length > 0) {
      <section class="border-b border-gray-6 py-3" aria-labelledby="recent-searches-title">
        <div class="flex items-center justify-between gap-3 px-4 pb-2">
          <h2 id="recent-searches-title" class="text-xs font-medium uppercase tracking-wide text-gray-11">
            Buscas recentes
          </h2>
          <button type="button" class="ui-ghost-btn text-sm" data-size="sm" (click)="recent.clear()">
            Limpar
          </button>
        </div>
        <ul class="flex flex-wrap gap-1.5 px-4" aria-label="Buscas recentes">
          @for (term of recent.items(); track term) {
            <li class="inline-flex max-w-full items-center rounded-full border border-gray-6 bg-gray-2">
              <button
                type="button"
                class="flex min-h-10 min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-0.5 text-[13px] text-gray-12 md:min-h-8 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                (click)="pick.emit(term)"
              >
                <i class="ph ph-clock-counter-clockwise text-gray-10" aria-hidden="true"></i>
                <span class="truncate">{{ term }}</span>
              </button>
              <button
                type="button"
                class="flex size-10 shrink-0 md:size-8 items-center justify-center rounded-full text-gray-11 transition-colors hover:bg-gray-4 hover:text-gray-12 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                [attr.aria-label]="'Remover ' + term + ' das buscas recentes'"
                (click)="recent.remove(term)"
              >
                <i class="ph ph-x" aria-hidden="true"></i>
              </button>
            </li>
          }
        </ul>
      </section>
    }

    @if (showGames()) {
      <section class="border-b border-gray-6" aria-labelledby="search-trending-title">
        <h2 id="search-trending-title" class="flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-11">
          <i class="ph ph-trend-up text-blue-11" aria-hidden="true"></i> Em alta
        </h2>
        @switch (trendingState()) {
          @case ('error') {
            <div class="flex items-center justify-between gap-3 px-4 pb-4" role="alert">
              <p class="text-sm text-gray-11">Não foi possível carregar os jogos em alta.</p>
              <button type="button" class="ui-secondary-btn" (click)="loadTrending()">Tentar novamente</button>
            </div>
          }
          @case ('ready') {
            @if (trending().length > 0) {
              <ul class="grid grid-cols-4 gap-px" aria-label="Jogos em alta">
                @for (game of trending(); track game.$id) {
                  <li class="flex min-w-0 flex-col">
                    <ui-game-card [game]="game" transitionScope="search-trending" [priority]="$index < 4"></ui-game-card>
                  </li>
                }
              </ul>
            } @else {
              <p class="px-4 pb-4 text-sm text-gray-11">Ainda não há jogos em alta.</p>
            }
          }
          @default {
            <ul class="grid grid-cols-4 gap-px" aria-busy="true" aria-label="Carregando jogos em alta">
              @for (slot of trendingSlots; track slot) {
                <li class="ui-cover-skeleton aspect-3/4"></li>
              }
            </ul>
          }
        }
      </section>

      <section class="border-b border-gray-6" aria-labelledby="search-upcoming-title">
        <div class="flex items-center justify-between gap-3 px-4 py-3">
          <h2 id="search-upcoming-title" class="flex items-center gap-2 text-sm font-medium text-gray-11">
            <i class="ph ph-calendar-star text-blue-11" aria-hidden="true"></i> Mais aguardados
          </h2>
          <a
            class="rounded text-sm text-blue-11 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            routerLink="/buscar"
            [queryParams]="{ view: 'hyped-upcoming' }"
          >
            Ver todos
          </a>
        </div>
        @switch (upcomingState()) {
          @case ('error') {
            <div class="flex items-center justify-between gap-3 px-4 pb-4" role="alert">
              <p class="text-sm text-gray-11">Não foi possível carregar os mais aguardados.</p>
              <button type="button" class="ui-secondary-btn" (click)="loadUpcoming()">Tentar novamente</button>
            </div>
          }
          @case ('ready') {
            @if (upcoming().length > 0) {
              <ul class="grid grid-cols-4 gap-px" aria-label="Jogos mais aguardados">
                @for (game of upcoming(); track game.$id) {
                  <li class="flex min-w-0 flex-col">
                    <ui-game-card
                      [game]="game"
                      transitionScope="search-upcoming"
                      [entryStatus]="game.zEntry?.status"
                    ></ui-game-card>
                  </li>
                }
              </ul>
            } @else {
              <p class="px-4 pb-4 text-sm text-gray-11">Nenhum lançamento aguardado por enquanto.</p>
            }
          }
          @default {
            <ul class="grid grid-cols-4 gap-px" aria-busy="true" aria-label="Carregando jogos mais aguardados">
              @for (slot of upcomingSlots; track slot) {
                <li class="ui-cover-skeleton aspect-3/4"></li>
              }
            </ul>
          }
        }
      </section>
    }
  `,
})
export class SearchDiscovery {
  /** Vitrines de jogos só fazem sentido na busca de jogos. */
  readonly showGames = input(true);
  /** Pessoa escolheu uma busca recente. */
  readonly pick = output<string>();

  readonly recent = inject(RecentSearchesStore);
  private readonly zStats = inject(ZStatsService);
  private readonly gameService = inject(GameService);
  private readonly auth = inject(AuthStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly trending = signal<GameRow[]>([]);
  readonly trendingState = signal<SectionState>('idle');
  readonly upcoming = signal<GameWithEntry[]>([]);
  readonly upcomingState = signal<SectionState>('idle');
  readonly trendingSlots = Array.from({ length: TRENDING_GAMES_LIMIT }, (_, i) => i);
  readonly upcomingSlots = Array.from({ length: UPCOMING_GAMES_LIMIT }, (_, i) => i);

  private trendingRequest = 0;
  private upcomingRequest = 0;

  constructor() {
    effect(() => {
      if (!this.showGames() || !this.isBrowser) return;
      untracked(() => {
        if (this.trendingState() === 'idle') void this.loadTrending();
        if (this.upcomingState() === 'idle') void this.loadUpcoming();
      });
    });
  }

  async loadTrending() {
    const request = ++this.trendingRequest;
    this.trendingState.set('loading');
    try {
      const games = await this.zStats.getTrendingGames({
        total: TRENDING_GAMES_LIMIT,
      });
      if (request !== this.trendingRequest) return;
      this.trending.set(games.filter((game) => !!game?.$id && !!game.slug));
      this.trendingState.set('ready');
    } catch (error) {
      if (request !== this.trendingRequest) return;
      console.error(error);
      this.trendingState.set('error');
    }
  }

  async loadUpcoming() {
    const request = ++this.upcomingRequest;
    this.upcomingState.set('loading');
    try {
      const response = await this.gameService.getUpcomingHypedGames({
        pageSize: UPCOMING_GAMES_LIMIT,
        offset: 0,
        fingerprint: this.auth.profile()?.fingerprint,
      });
      if (request !== this.upcomingRequest) return;
      this.upcoming.set(response.rows.slice(0, UPCOMING_GAMES_LIMIT));
      this.upcomingState.set('ready');
    } catch (error) {
      if (request !== this.upcomingRequest) return;
      console.error(error);
      this.upcomingState.set('error');
    }
  }
}
