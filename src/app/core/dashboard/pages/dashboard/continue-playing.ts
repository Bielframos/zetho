import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  PLATFORM_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiZethoIcon } from '../../../../shared/ui/zetho-icon';
import { AuthStore } from '../../../auth/auth.store';
import { EntryLogSheet } from '../../../zEntries/entry-log/entry-log-sheet.service';
import type { EntryLogGame } from '../../../zEntries/entry-log/entry-log.types';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import type { ProfileEntry, ZEntryRow } from '../../../zEntries/zEntries.types';

export const CONTINUE_PLAYING_LIMIT = 12;

/** Jogo em andamento na faixa: o registro sem o jogo embutido e o jogo à parte. */
export type PlayingItem = { entry: ZEntryRow; game: EntryLogGame };

/**
 * Faixa "Continue jogando" no topo do feed: os jogos com status Jogando de
 * quem está logado, com atalhos para concluir ("Zerei") e atualizar as horas
 * na folha de registro (DIA-2). Só aparece quando há jogos em andamento — sem
 * esqueleto, para não empurrar o feed enquanto carrega — e some em silêncio
 * se a leitura falhar.
 */
@Component({
  selector: 'app-continue-playing',
  standalone: true,
  imports: [RouterLink, UiZethoIcon],
  host: { class: 'block' },
  template: `
    @if (items().length > 0) {
      <section class="border-b border-gray-6 py-3" aria-labelledby="continue-playing-title">
        <div class="flex items-center justify-between gap-2 px-4 pb-2">
          <h2
            #heading
            id="continue-playing-title"
            tabindex="-1"
            class="text-sm font-medium text-gray-11 focus:outline-none"
          >
            Continue jogando
          </h2>
          @if (overflowing()) {
            <div class="hidden gap-1 md:flex">
              <button
                type="button"
                class="flex size-8 items-center justify-center rounded-full border border-gray-6 text-gray-11 hover:bg-gray-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-40"
                aria-label="Jogos anteriores"
                aria-controls="continue-playing-list"
                [disabled]="!canPrev()"
                (click)="scrollPage(-1)"
              >
                <i class="ph ph-caret-left" aria-hidden="true"></i>
              </button>
              <button
                type="button"
                class="flex size-8 items-center justify-center rounded-full border border-gray-6 text-gray-11 hover:bg-gray-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-40"
                aria-label="Próximos jogos"
                aria-controls="continue-playing-list"
                [disabled]="!canNext()"
                (click)="scrollPage(1)"
              >
                <i class="ph ph-caret-right" aria-hidden="true"></i>
              </button>
            </div>
          }
        </div>
        <ul
          #list
          id="continue-playing-list"
          (scroll)="updateScroll()"
          class="flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin]"
          aria-label="Jogos em andamento"
        >
          @for (item of items(); track item.entry.gameId) {
            <li class="flex w-64 shrink-0 snap-start items-center gap-3 rounded-lg border border-gray-6 p-2">
              <a
                class="shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                [routerLink]="item.game.slug ? ['/jogo', item.game.slug] : null"
                aria-hidden="true"
                tabindex="-1"
              >
                @if (item.game.coverUrl) {
                  <img
                    [src]="item.game.coverUrl"
                    alt=""
                    loading="lazy"
                    class="h-14 w-10 rounded bg-gray-3 object-cover"
                  />
                } @else {
                  <span class="background-pattern flex h-14 w-10 items-center justify-center rounded border border-dashed border-gray-6 text-gray-10">
                    <i class="ph ph-game-controller" aria-hidden="true"></i>
                  </span>
                }
              </a>
              <div class="min-w-0 flex-1">
                <a
                  class="block truncate rounded text-sm text-gray-12 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  [routerLink]="item.game.slug ? ['/jogo', item.game.slug] : null"
                  >{{ item.game.name }}</a
                >
                <p class="text-xs text-gray-10">{{ playtimeLabel(item.entry) }}</p>
                <div class="mt-1 flex gap-1.5">
                  <button
                    type="button"
                    class="ui-action-btn min-h-8 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    [attr.aria-label]="'Zerei ' + item.game.name"
                    [disabled]="busy() === item.entry.gameId"
                    (click)="complete(item)"
                  >
                    <ui-zetho-icon class="text-link [&_svg]:size-3.5" /> Zerei
                  </button>
                  <button
                    type="button"
                    class="ui-action-btn min-h-8 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    [attr.aria-label]="'Atualizar horas de ' + item.game.name"
                    [disabled]="busy() === item.entry.gameId"
                    (click)="updateHours(item, $event)"
                  >
                    <i class="ph ph-clock" aria-hidden="true"></i> Horas
                  </button>
                </div>
              </div>
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class ContinuePlaying {
  private readonly auth = inject(AuthStore);
  private readonly entries = inject(ZEntryService);
  private readonly sheet = inject(EntryLogSheet);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  readonly items = signal<PlayingItem[]>([]);
  /** Jogo com a folha aberta a partir da faixa (evita abrir duas vezes). */
  readonly busy = signal<string | null>(null);

  /** A faixa tem mais cartões do que cabem na largura visível. */
  readonly overflowing = signal(false);
  readonly canPrev = signal(false);
  readonly canNext = signal(false);

  private resizeObserver: ResizeObserver | null = null;
  private observed: HTMLElement | null = null;
  private generation = 0;
  private viewer: string | null | undefined;

  constructor() {
    effect(() => {
      const fingerprint = this.auth.profile()?.fingerprint ?? null;
      untracked(() => {
        if (fingerprint === this.viewer) return;
        this.viewer = fingerprint;
        void this.load(fingerprint);
      });
    });

    // Recalcula as setas quando a faixa aparece, muda de tamanho ou de cartões.
    effect(() => {
      const list = this.list()?.nativeElement ?? null;
      this.items();
      if (!this.isBrowser) return;
      if (list !== this.observed) {
        this.resizeObserver?.disconnect();
        this.observed = list;
        if (list && typeof ResizeObserver !== 'undefined') {
          this.resizeObserver ??= new ResizeObserver(() => this.updateScroll());
          this.resizeObserver.observe(list);
        }
      }
      afterNextRender(() => this.updateScroll(), { injector: this.injector });
    });
    this.destroyRef.onDestroy(() => this.resizeObserver?.disconnect());
  }

  /** Lê a posição da faixa e decide quais setas aparecem e quais estão ativas. */
  updateScroll() {
    const list = this.list()?.nativeElement;
    if (!list) {
      this.overflowing.set(false);
      return;
    }
    const max = list.scrollWidth - list.clientWidth;
    this.overflowing.set(max > 1);
    this.canPrev.set(list.scrollLeft > 1);
    this.canNext.set(list.scrollLeft < max - 1);
  }

  /** Rola uma "página" (a largura visível) para a esquerda (-1) ou direita (1). */
  scrollPage(direction: -1 | 1) {
    const list = this.list()?.nativeElement;
    if (!list) return;
    const reduced =
      this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    list.scrollBy({
      left: direction * list.clientWidth,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }

  playtimeLabel(entry: ZEntryRow) {
    const minutes = entry.playtimeMinutes ?? 0;
    if (minutes <= 0) return 'Sem horas registradas';
    if (minutes < 60) return `${minutes} min jogados`;
    const hours = Math.round(minutes / 60);
    return hours === 1 ? '1 hora jogada' : `${hours} horas jogadas`;
  }

  /** "Zerei": grava o status na hora e abre a folha para completar o registro. */
  async complete(item: PlayingItem) {
    // O cartão sai da faixa ao concluir: o foco volta para o título dela.
    await this.openSheet(item, {
      status: 'completed',
      returnFocus: this.heading()?.nativeElement ?? null,
    });
  }

  /** Abre a folha no status atual, onde ficam as horas jogadas. */
  async updateHours(item: PlayingItem, event?: Event) {
    await this.openSheet(item, {
      returnFocus: (event?.currentTarget as HTMLElement | null) ?? null,
    });
  }

  private async openSheet(
    item: PlayingItem,
    options: { status?: 'completed'; returnFocus: HTMLElement | null },
  ) {
    if (this.busy()) return;
    const generation = this.generation;
    this.busy.set(item.entry.gameId);
    try {
      const result = await this.sheet.open(item.game, {
        ...options,
        entry: item.entry,
      });
      if (generation !== this.generation) return;
      this.applyResult(item.entry.gameId, result.entry);
    } finally {
      if (generation === this.generation) this.busy.set(null);
    }
  }

  private applyResult(gameId: string, entry: ZEntryRow | null) {
    if (!entry) return;
    if (entry.status !== 'playing') {
      this.items.update((items) =>
        items.filter((item) => item.entry.gameId !== gameId),
      );
      if (this.items().length === 0) return;
      const active = this.document.activeElement;
      if (!active || active === this.document.body)
        this.heading()?.nativeElement.focus();
      return;
    }
    this.items.update((items) =>
      items.map((item) =>
        item.entry.gameId === gameId ? { ...item, entry: { ...item.entry, ...entry } } : item,
      ),
    );
  }

  private async load(fingerprint: string | null) {
    const generation = ++this.generation;
    this.items.set([]);
    this.busy.set(null);
    if (!fingerprint || !this.isBrowser) return;
    try {
      const page = await this.entries.getUserEntries(fingerprint, 'playing', {
        pageSize: CONTINUE_PLAYING_LIMIT,
        offset: 0,
      });
      if (generation !== this.generation) return;
      this.items.set(
        page.rows
          .filter((row) => row.status === 'playing' && !!row.game?.$id)
          .map(toPlayingItem),
      );
    } catch (error) {
      if (generation !== this.generation) return;
      console.error(error);
      this.items.set([]);
    }
  }
}

function toPlayingItem(row: ProfileEntry): PlayingItem {
  const { game, groupKey: _groupKey, ...entry } = row;
  return {
    entry: entry as ZEntryRow,
    game: {
      $id: game.$id,
      name: game.name,
      slug: game.slug,
      coverUrl: game.coverUrl,
      releaseYear: game.releaseYear,
      releaseDate: game.releaseDate,
    },
  };
}
