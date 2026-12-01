import {
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { AuthStore } from '../../../auth/auth.store';
import {
  DashboardFeedItem,
  DashboardService,
  FeedPage,
  FeedTab,
} from '../../dashboard.service';

export const FEED_PAGE_SIZE = 12;

const itemKey = (item: DashboardFeedItem) => `${item.type}:${item.$id}`;

/**
 * Estado paginado do feed da home, por aba.
 *
 * - Cada troca de aba ou de sessão abre uma "geração" nova: respostas de uma
 *   geração anterior são descartadas, inclusive no vai e volta A → B → A.
 * - Em "Conexões" sem nenhum item, o feed continua com o conteúdo de
 *   "Em alta" (`showingTrendingFallback`), junto das sugestões de perfis.
 * - Páginas seguintes não repetem itens já mostrados.
 *
 * Provido pelo componente da página: cada visita começa do zero.
 */
@Injectable()
export class DashboardFeedStore {
  private readonly api = inject(DashboardService);
  private readonly auth = inject(AuthStore);

  readonly tab = signal<FeedTab>('connections');
  /** De onde vêm os itens mostrados; difere da aba no fallback de Conexões. */
  readonly source = signal<FeedTab>('connections');
  readonly items = signal<DashboardFeedItem[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(false);
  readonly error = signal(false);
  readonly moreError = signal(false);

  readonly showingTrendingFallback = computed(
    () => this.tab() === 'connections' && this.source() === 'trending',
  );

  private generation = 0;
  private page = 1;
  private cursor: string | null = null;
  private viewerId: string | null | undefined;

  constructor() {
    // Primeira carga e troca de sessão no mesmo app.
    effect(() => {
      const viewerId = this.auth.user()?.$id ?? null;
      untracked(() => {
        if (viewerId === this.viewerId) return;
        this.viewerId = viewerId;
        void this.reload();
      });
    });
  }

  select(tab: FeedTab) {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    void this.reload();
  }

  async reload() {
    const generation = ++this.generation;
    const tab = this.tab();
    this.items.set([]);
    this.source.set(tab);
    this.hasMore.set(false);
    this.page = 1;
    this.cursor = null;
    this.error.set(false);
    this.moreError.set(false);
    this.loadingMore.set(false);
    this.loading.set(true);

    try {
      let source: FeedTab = tab;
      let page = await this.fetch(tab, 1, null);
      if (generation !== this.generation) return;

      if (tab === 'connections' && page.items.length === 0) {
        const fallback = await this.api
          .getTrendingFeed(FEED_PAGE_SIZE)
          .catch((error) => {
            console.error(error);
            return null;
          });
        if (generation !== this.generation) return;
        if (fallback && fallback.items.length > 0) {
          source = 'trending';
          page = fallback;
        }
      }

      this.source.set(source);
      this.apply(page, 1, false);
    } catch (error) {
      if (generation !== this.generation) return;
      console.error(error);
      this.error.set(true);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async loadMore() {
    if (
      this.loading() ||
      this.loadingMore() ||
      !this.hasMore() ||
      this.moreError()
    )
      return;
    const generation = this.generation;
    const source = this.source();
    const nextPage = this.page + 1;
    this.loadingMore.set(true);

    try {
      let page = await this.fetch(source, nextPage, this.cursor);
      let pageNumber = nextPage;
      // Um retrato expirado do "Em alta" pode devolver só itens já vistos;
      // segue adiante (com limite) para a sentinela não ficar parada.
      for (let skips = 0; skips < 3; skips++) {
        if (generation !== this.generation) return;
        if (this.apply(page, pageNumber, true) > 0 || !page.hasMore) break;
        pageNumber += 1;
        page = await this.fetch(source, pageNumber, this.cursor);
      }
    } catch (error) {
      if (generation !== this.generation) return;
      console.error(error);
      this.moreError.set(true);
    } finally {
      if (generation === this.generation) this.loadingMore.set(false);
    }
  }

  retryMore() {
    this.moreError.set(false);
    void this.loadMore();
  }

  private fetch(source: FeedTab, page: number, cursor: string | null) {
    if (source === 'trending')
      return this.api.getTrendingFeed(FEED_PAGE_SIZE, cursor);
    return this.api.getPersonalFeed(
      page,
      FEED_PAGE_SIZE,
      source,
      source === 'connections' ? cursor : null,
    );
  }

  /** Aplica a página e devolve quantos itens novos entraram. */
  private apply(page: FeedPage, pageNumber: number, append: boolean) {
    const incoming = page.items ?? [];
    let added = incoming.length;
    if (append) {
      const known = new Set(this.items().map(itemKey));
      const fresh = incoming.filter((item) => !known.has(itemKey(item)));
      added = fresh.length;
      this.items.update((items) => [...items, ...fresh]);
    } else {
      this.items.set(incoming);
    }
    this.page = pageNumber;
    this.cursor = page.nextCursor ?? null;
    this.hasMore.set(!!page.hasMore);
    return added;
  }
}
