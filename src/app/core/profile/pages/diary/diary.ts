import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { InfiniteScrollDirective } from '../../../../shared/ui/infinite-scroll';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiEmptyState } from '../../../../shared/ui/empty-state';
import { UiZethoIcon } from '../../../../shared/ui/zetho-icon';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { QuickLogDialog } from '../../../zEntries/quick-log/quick-log-dialog.service';
import { ProfileDiaryStore } from './diary.store';

const fullDate = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekday = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  timeZone: 'UTC',
});

/** Aba "Diário": linha do tempo mensal de jogos zerados e iniciados. */
@Component({
  selector: 'app-profile-diary',
  standalone: true,
  imports: [RouterLink, InfiniteScrollDirective, UiLoading, UiEmptyState, UiZethoIcon],
  providers: [ProfileDiaryStore],
  template: `
    <section aria-labelledby="profile-diary-title">
      <header
        class="flex w-full items-end justify-between gap-4 border-b border-gray-6 p-4"
      >
        <div class="min-w-0">
          <h1 id="profile-diary-title" class="text-2xl font-medium">Diário</h1>
          @if (store.loaded()) {
            <span class="text-gray-11">
              {{ store.total() }} {{ store.total() === 1 ? 'registro' : 'registros' }}
            </span>
          }
        </div>
        @if (store.isOwner()) {
          <button type="button" class="ui-secondary-btn shrink-0" (click)="register()">
            <i class="ph ph-plus" aria-hidden="true"></i>
            Registrar jogo
          </button>
        }
      </header>

      @if (!store.loaded() && store.loading()) {
        <ui-loading fallback="Carregando diário…" />
      } @else if (!store.loaded() && store.error()) {
        <div class="p-4" role="alert">
          <p class="text-danger">Não foi possível carregar o diário.</p>
          <button type="button" class="ui-secondary-btn mt-3" (click)="store.loadMore()">
            Tentar novamente
          </button>
        </div>
      } @else if (store.loaded() && !store.rows().length) {
        @if (store.isOwner()) {
          <ui-empty-state
            icon="ph ph-notebook"
            title="Seu diário está vazio"
            description="Os jogos que você zerar ou começar a jogar aparecem aqui, organizados por mês."
            actionLabel="Registrar jogo"
            (action)="register()"
          />
        } @else {
          <ui-empty-state
            icon="ph ph-notebook"
            title="Diário vazio"
            [description]="(profile?.gamertag || 'Este jogador') + ' ainda não registrou jogos zerados ou em andamento.'"
          />
        }
      } @else {
        @for (group of store.groups(); track group.key) {
          <section [attr.aria-labelledby]="'diary-month-' + group.key">
            <h2
              [id]="'diary-month-' + group.key"
              class="border-b border-gray-6 bg-gray-2 px-4 py-2 text-sm font-medium text-gray-11"
            >
              {{ group.label }}
            </h2>
            <ol class="flex flex-col divide-y divide-gray-6 border-b border-gray-6">
              @for (row of group.rows; track row.$id) {
                <li class="flex items-center gap-3 px-4 py-3">
                  <div class="w-10 shrink-0 text-center" aria-hidden="true">
                    @if (row.date) {
                      <span class="block text-xl leading-none tabular-nums text-gray-12">
                        {{ dayOf(row.date) }}
                      </span>
                      <span class="mt-1 block text-xs text-gray-10">{{ weekdayOf(row.date) }}</span>
                    } @else {
                      <span class="block text-xl leading-none text-gray-10">—</span>
                    }
                  </div>
                  <a
                    [routerLink]="['/jogo', row.game.slug]"
                    class="shrink-0 rounded focus:outline-none focus:ring-2 focus:ring-focus-ring"
                    tabindex="-1"
                    aria-hidden="true"
                  >
                    @if (row.game.coverUrl) {
                      <img
                        [src]="row.game.coverUrl"
                        alt=""
                        loading="lazy"
                        class="h-16 w-11 rounded object-cover"
                      />
                    } @else {
                      <div class="background-pattern h-16 w-11 rounded border border-gray-6"></div>
                    }
                  </a>
                  <div class="min-w-0 flex-1">
                    <a
                      [routerLink]="['/jogo', row.game.slug]"
                      class="block truncate text-gray-12 hover:underline focus:outline-none focus:ring-2 focus:ring-focus-ring"
                    >
                      {{ row.game.name }}
                    </a>
                    <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-11">
                      <span class="inline-flex items-center gap-1">
                        @if (row.kind === 'completed') {
                          <ui-zetho-icon class="text-warning [&_svg]:h-3.5 [&_svg]:w-3.5" />
                          Zerou
                        } @else {
                          <i class="ph ph-game-controller" aria-hidden="true"></i>
                          Começou
                        }
                        @if (row.date) {
                          <time class="sr-only" [attr.datetime]="row.date">
                            em {{ fullDateOf(row.date) }}
                          </time>
                        }
                      </span>
                      @if (row.rating) {
                        <span class="inline-flex items-center gap-0.5">
                          <i class="ph-fill ph-star text-warning" aria-hidden="true"></i>
                          <span class="sr-only">Nota</span>
                          <span class="tabular-nums">{{ formatRating(row.rating) }}</span>
                        </span>
                      }
                      @if (row.platformName) {
                        <span>· {{ row.platformName }}</span>
                      }
                      @if (row.replays) {
                        <span>· {{ row.replays === 1 ? 'rejogado 1 vez' : 'rejogado ' + row.replays + ' vezes' }}</span>
                      }
                      @if (row.playtimeMinutes) {
                        <span>· {{ formatHours(row.playtimeMinutes) }}</span>
                      }
                    </p>
                    @if (store.isOwner() && store.notes()[row.gameId]; as note) {
                      <p class="mt-2 flex gap-1.5 text-sm text-gray-11">
                        <i class="ph ph-lock-simple mt-0.5 shrink-0" aria-hidden="true"></i>
                        <span class="sr-only">Anotação pessoal, só você vê:</span>
                        <span class="min-w-0 whitespace-pre-line break-words">{{ note }}</span>
                      </p>
                    }
                  </div>
                </li>
              }
            </ol>
          </section>
        }

        @if (store.isOwner() && store.notesError()) {
          <p class="px-4 pt-3 text-xs text-gray-11">
            Não foi possível carregar suas anotações agora.
          </p>
        }
        @if (store.error()) {
          <div class="p-4" role="alert">
            <p class="text-sm text-danger">Não foi possível carregar mais registros.</p>
            <button type="button" class="ui-secondary-btn mt-3" (click)="store.loadMore()">
              Tentar novamente
            </button>
          </div>
        } @else if (store.hasMore()) {
          <div
            uiInfiniteScroll
            [disabled]="store.loading()"
            (scrolled)="store.loadMore()"
            class="flex justify-center p-4"
          >
            @if (store.loading()) {
              <ui-loading [inline]="true" size="sm" fallback="Carregando mais…" />
            } @else {
              <button type="button" class="ui-ghost-btn" (click)="store.loadMore()">
                Carregar mais
              </button>
            }
          </div>
        }
      }
    </section>
  `,
})
export class ProfileDiaryPage {
  readonly store = inject(ProfileDiaryStore);
  private readonly profiles = inject(ProfileStore);
  private readonly quickLog = inject(QuickLogDialog);

  constructor() {
    inject(ProfileLayoutStore).sidebarComponent.set(null);
  }

  get profile() {
    return this.profiles.current();
  }

  register() {
    this.quickLog.open();
  }

  dayOf(date: string) {
    return Number(date.slice(8, 10));
  }

  weekdayOf(date: string) {
    return weekday.format(new Date(`${date}T00:00:00.000Z`)).replace('.', '');
  }

  fullDateOf(date: string) {
    return fullDate.format(new Date(`${date}T00:00:00.000Z`));
  }

  formatRating(value: number) {
    return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }

  formatHours(minutes: number) {
    const hours = Math.round((minutes / 60) * 10) / 10;
    return `${hours.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  }
}
