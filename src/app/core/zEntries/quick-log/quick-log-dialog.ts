import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiSheet } from '../../../shared/ui/sheet.directive';
import { UiLoading } from '../../../shared/ui/loading';
import { UiStatusPicker } from '../status-picker/status-picker';
import {
  GameQuickEntryStore,
  isQuickEntryAvailable,
} from '../../../shared/ui/game-card/game-quick-entry.store';
import { GameService } from '../../games/games.service';
import type { GameRow } from '../../games/game.types';
import { NotificationStore } from '../../system/notifications/notification.store';
import type { ZEntryRow } from '../zEntries.types';
import { EntryLogSheet } from '../entry-log/entry-log-sheet.service';
import {
  EntryLogGame,
  EntryLogStatus,
  PLAYED_STATUSES,
  STATUS_LABELS,
} from '../entry-log/entry-log.types';
import {
  QuickLogDialogHostRegistry,
  QuickLogDialogStore,
  QuickLogSession,
} from './quick-log-dialog.store';

type SearchState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

/**
 * Diálogo global "Registrar": buscar o jogo, escolher o status e, para
 * Zerei/Jogando/Dropei, completar na folha de registro (com o status já salvo).
 */
@Component({
  selector: 'ui-quick-log-dialog',
  standalone: true,
  imports: [UiSheet, UiLoading, UiStatusPicker],
  template: `
    <dialog
      uiSheet
      [sheetOpen]="open()"
      [sheetReturnFocus]="view()?.returnFocus"
      (sheetOpenChange)="!$event && store.close()"
      aria-labelledby="quick-log-title"
      class="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md border-0 border-l border-gray-4 bg-gray-1 p-0 text-gray-12 open:flex open:flex-col"
    >
      <header
        class="flex shrink-0 items-center justify-between gap-3 border-b border-gray-6 px-4 py-4"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex h-11 w-11 shrink-0 items-center justify-center border border-gray-6"
          >
            <i class="ph ph-plus-circle text-xl text-blue-11" aria-hidden="true"></i>
          </div>
          <h2 id="quick-log-title" class="text-xl text-gray-12">Registrar jogo</h2>
        </div>
        <button
          type="button"
          class="ui-ghost-btn shrink-0"
          data-size="icon"
          aria-label="Fechar"
          (click)="store.close()"
        >
          <i class="ph ph-x" aria-hidden="true"></i>
        </button>
      </header>

      @if (selected(); as game) {
        <div class="discreet-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div class="flex items-center gap-3 border-b border-gray-6 px-4 py-4">
            @if (game.coverUrl) {
              <img [src]="game.coverUrl" alt="" class="h-16 w-11 shrink-0 rounded object-cover" />
            } @else {
              <div
                class="background-pattern flex h-16 w-11 shrink-0 items-center justify-center rounded border border-gray-6"
                aria-hidden="true"
              >
                <i class="ph ph-game-controller text-gray-10"></i>
              </div>
            }
            <div class="min-w-0 flex-1">
              <p class="truncate text-lg text-gray-12">{{ game.name }}</p>
              @if (yearOf(game); as year) {
                <p class="text-xs text-gray-10">{{ year }}</p>
              }
            </div>
            @if (!fixedGame()) {
              <button type="button" class="ui-ghost-btn shrink-0" (click)="backToSearch()">
                <i class="ph ph-arrow-left" aria-hidden="true"></i>
                Trocar
              </button>
            }
          </div>

          <div class="p-4">
            <p class="mb-3 text-sm text-gray-11">Como esse jogo entra na sua conta?</p>
            <div class="overflow-hidden rounded-lg border border-gray-6">
              <ui-status-picker
                #picker
                label="Status do jogo"
                [status]="currentStatus()"
                [busy]="busy()"
                [released]="released()"
                (picked)="choose($event)"
              />
            </div>
            <button
              type="button"
              class="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-focus-ring disabled:pointer-events-none disabled:opacity-50"
              [class.border-gray-6]="currentStatus() !== 'wishlist'"
              [class.text-gray-11]="currentStatus() !== 'wishlist'"
              [class.hover:bg-gray-3]="currentStatus() !== 'wishlist'"
              [class.border-blue-9]="currentStatus() === 'wishlist'"
              [class.bg-blue-3]="currentStatus() === 'wishlist'"
              [class.text-blue-11]="currentStatus() === 'wishlist'"
              [attr.aria-pressed]="currentStatus() === 'wishlist'"
              [disabled]="busy()"
              (click)="choose('wishlist')"
            >
              <i class="ph ph-shopping-bag" aria-hidden="true"></i>
              Adicionar à lista de desejos
            </button>
            <div class="mt-3 grid gap-2 text-xs text-gray-11" aria-live="polite">
              @if (entryLoading()) {
                <ui-loading [inline]="true" size="sm" fallback="Carregando seu registro…" />
              }
              @if (busy()) {
                <ui-loading [inline]="true" size="sm" fallback="Salvando…" />
              }
              @if (!released()) {
                <p>Os status de jogatina ficam disponíveis após o lançamento.</p>
              }
            </div>
            @if (error()) {
              <p
                role="alert"
                class="mt-3 rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger"
              >
                {{ error() }}
              </p>
            }
          </div>
        </div>
      } @else {
        <div class="shrink-0 border-b border-gray-6 p-4">
          <label for="quick-log-search" class="sr-only">Buscar jogo</label>
          <div class="relative">
            <i
              class="ph ph-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-10"
              aria-hidden="true"
            ></i>
            <input
              #search
              id="quick-log-search"
              type="search"
              role="combobox"
              autocomplete="off"
              aria-autocomplete="list"
              aria-controls="quick-log-results"
              [attr.aria-expanded]="searchState() === 'ready'"
              [attr.aria-activedescendant]="
                searchState() === 'ready' && active() >= 0 ? optionId(active()) : null
              "
              placeholder="Buscar pelo nome do jogo"
              class="min-h-12 w-full rounded-lg border border-line-strong bg-gray-2 py-2 pl-10 pr-3 text-gray-12 placeholder:text-gray-10 focus:outline-none focus:ring-2 focus:ring-focus-ring"
              [value]="query()"
              (input)="onQuery($any($event.target).value)"
              (keydown)="onSearchKeydown($event)"
            />
          </div>
        </div>
        <div class="discreet-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <p class="sr-only" role="status">{{ resultsAnnouncement() }}</p>
          @switch (searchState()) {
            @case ('idle') {
              <p class="px-4 py-6 text-sm text-gray-11">
                Digite pelo menos {{ minQuery }} letras para buscar.
              </p>
            }
            @case ('loading') {
              <ui-loading variant="subtle" fallback="Buscando jogos…" />
            }
            @case ('error') {
              <div role="alert" class="px-4 py-6 text-sm text-gray-11">
                Não foi possível buscar agora.
                <button type="button" class="text-blue-11 hover:underline" (click)="retrySearch()">
                  Tentar novamente
                </button>
              </div>
            }
            @case ('empty') {
              <p class="px-4 py-6 text-sm text-gray-11">
                Nenhum jogo encontrado para “{{ query().trim() }}”.
              </p>
            }
            @case ('ready') {
              <ul
                id="quick-log-results"
                role="listbox"
                aria-label="Resultados da busca"
                class="flex flex-col divide-y divide-gray-6"
              >
                @for (game of results(); track game.$id; let index = $index) {
                  <li
                    role="option"
                    [id]="optionId(index)"
                    [attr.aria-selected]="active() === index"
                    class="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-3"
                    [class.bg-gray-3]="active() === index"
                    (mousedown)="$event.preventDefault()"
                    (mousemove)="active.set(index)"
                    (click)="select(game)"
                  >
                    @if (game.coverUrl) {
                      <img [src]="game.coverUrl" alt="" class="h-12 w-9 shrink-0 rounded object-cover" />
                    } @else {
                      <div
                        class="background-pattern h-12 w-9 shrink-0 rounded border border-gray-6"
                        aria-hidden="true"
                      ></div>
                    }
                    <div class="min-w-0">
                      <p class="truncate text-sm text-gray-12">{{ game.name }}</p>
                      @if (yearOf(game); as year) {
                        <p class="text-xs text-gray-10">{{ year }}</p>
                      }
                    </div>
                  </li>
                }
              </ul>
            }
          }
        </div>
      }
    </dialog>
  `,
})
export class UiQuickLogDialog {
  readonly store = inject(QuickLogDialogStore);
  private readonly games = inject(GameService);
  private readonly quick = inject(GameQuickEntryStore);
  private readonly sheet = inject(EntryLogSheet);
  private readonly notification = inject(NotificationStore);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly picker = viewChild(UiStatusPicker);

  readonly labels = STATUS_LABELS;
  readonly minQuery = MIN_QUERY;

  /** Última sessão: mantém o conteúdo durante a animação de saída. */
  readonly view = linkedSignal<QuickLogSession | null, QuickLogSession | null>({
    source: this.store.session,
    computation: (session, previous) => session ?? previous?.value ?? null,
  });
  readonly open = computed(() => !!this.store.session());
  readonly fixedGame = computed(() => !!this.view()?.game);

  readonly query = signal('');
  readonly results = signal<GameRow[]>([]);
  readonly searchState = signal<SearchState>('idle');
  readonly active = signal(-1);
  readonly selected = signal<EntryLogGame | null>(null);
  readonly entry = signal<ZEntryRow | null>(null);
  readonly entryLoading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly currentStatus = computed(() => this.entry()?.status ?? null);
  readonly released = computed(() => {
    const game = this.selected();
    return !!game && isQuickEntryAvailable(game as GameRow);
  });
  readonly resultsAnnouncement = computed(() => {
    switch (this.searchState()) {
      case 'ready':
        return `${this.results().length} jogos encontrados`;
      case 'empty':
        return 'Nenhum jogo encontrado';
      default:
        return '';
    }
  });

  private timer?: ReturnType<typeof setTimeout>;
  private searchVersion = 0;
  private entryVersion = 0;

  constructor() {
    this.destroyRef.onDestroy(inject(QuickLogDialogHostRegistry).register());
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
    let lastId: number | null = null;
    effect(() => {
      const session = this.store.session();
      if (!session || session.id === lastId) return;
      lastId = session.id;
      untracked(() => this.reset(session));
    });
  }

  optionId(index: number) {
    return `quick-log-option-${index}`;
  }

  yearOf(game: EntryLogGame): string | null {
    const year = game.releaseYear?.toString().trim();
    if (year && /^\d{4}$/.test(year)) return year;
    const raw = game.rawReleaseDate || game.releaseDate;
    return raw && /^\d{4}-/.test(raw) ? raw.slice(0, 4) : null;
  }

  canChoose(status: EntryLogStatus) {
    return status === 'wishlist' || this.released();
  }

  onQuery(value: string) {
    this.query.set(value);
    clearTimeout(this.timer);
    const version = ++this.searchVersion;
    if (value.trim().length < MIN_QUERY) {
      this.results.set([]);
      this.active.set(-1);
      this.searchState.set('idle');
      return;
    }
    this.searchState.set('loading');
    this.timer = setTimeout(() => void this.search(version), DEBOUNCE_MS);
  }

  retrySearch() {
    this.onQuery(this.query());
  }

  onSearchKeydown(event: KeyboardEvent) {
    const count = this.searchState() === 'ready' ? this.results().length : 0;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!count) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.update((index) => (index + step + count) % count);
      this.scrollActiveIntoView();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const game = this.results()[this.active()] ?? (count ? this.results()[0] : null);
      if (game) this.select(game);
    }
  }

  select(game: EntryLogGame) {
    this.selected.set(game);
    this.error.set('');
    void this.loadEntry(game);
    this.focusStatus();
  }

  backToSearch() {
    this.selected.set(null);
    this.entry.set(null);
    this.error.set('');
    this.entryVersion++;
    this.focusSearch();
  }

  async choose(status: EntryLogStatus) {
    const game = this.selected();
    const session = this.view();
    if (!game || this.busy() || !this.canChoose(status)) return;
    this.error.set('');
    if ((PLAYED_STATUSES as readonly string[]).includes(status)) {
      // A folha grava o status (sem desmarcar) e devolve o foco a quem abriu.
      this.store.close();
      void this.sheet.open(game, {
        status: status as 'completed' | 'playing' | 'dropped',
        ...(this.entryLoading() ? {} : { entry: this.entry() }),
        returnFocus: session?.returnFocus ?? null,
      });
      return;
    }
    if (this.currentStatus() === status) {
      this.notification.show({
        message: `${game.name} já está em ${this.labels[status]}.`,
        type: 'info',
      });
      this.store.close();
      return;
    }
    this.busy.set(true);
    try {
      await this.quick.save(
        game as GameRow,
        this.entryLoading() ? null : this.entry(),
        status as 'backlog' | 'wishlist',
      );
      if (this.destroyRef.destroyed) return;
      this.notification.show({
        message: `${game.name}: ${this.labels[status]}`,
        type: 'success',
      });
      this.store.close();
    } catch {
      if (!this.destroyRef.destroyed)
        this.error.set('Não foi possível salvar. Tente novamente.');
    } finally {
      if (!this.destroyRef.destroyed) this.busy.set(false);
    }
  }

  private reset(session: QuickLogSession) {
    clearTimeout(this.timer);
    this.searchVersion++;
    this.entryVersion++;
    this.busy.set(false);
    this.error.set('');
    this.entry.set(null);
    this.results.set([]);
    this.active.set(-1);
    this.searchState.set('idle');
    this.query.set('');
    if (session.game) {
      this.select(session.game);
      return;
    }
    this.selected.set(null);
    if (session.query) this.onQuery(session.query);
    this.focusSearch();
  }

  private async search(version: number) {
    const query = this.query().trim();
    try {
      const page = await this.games.searchGame(query, { pageSize: 8 });
      if (this.destroyRef.destroyed || version !== this.searchVersion) return;
      this.results.set(page.rows);
      this.active.set(page.rows.length ? 0 : -1);
      this.searchState.set(page.rows.length ? 'ready' : 'empty');
    } catch {
      if (this.destroyRef.destroyed || version !== this.searchVersion) return;
      this.results.set([]);
      this.searchState.set('error');
    }
  }

  private async loadEntry(game: EntryLogGame) {
    const version = ++this.entryVersion;
    this.entryLoading.set(true);
    this.entry.set(null);
    try {
      const entry = await this.quick.load(game as GameRow);
      if (version === this.entryVersion) this.entry.set(entry);
    } catch {
      // Sem o registro atual, a escolha segue funcionando: o status nunca é desmarcado.
    } finally {
      if (version === this.entryVersion) this.entryLoading.set(false);
    }
  }

  private focusSearch() {
    afterNextRender(
      () => this.searchInput()?.nativeElement.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  private focusStatus() {
    afterNextRender(
      () => this.picker()?.focusFirst(),
      { injector: this.injector },
    );
  }

  private scrollActiveIntoView() {
    afterNextRender(
      () =>
        this.document
          .getElementById(this.optionId(this.active()))
          ?.scrollIntoView?.({ block: 'nearest' }),
      { injector: this.injector },
    );
  }
}
