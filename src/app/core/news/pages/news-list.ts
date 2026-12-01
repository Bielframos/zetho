import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs/operators';
import { InfiniteScrollDirective } from '../../../shared/ui/infinite-scroll';
import { UiLoading } from '../../../shared/ui/loading';
import { UiSkeleton } from '../../../shared/ui/skeleton';
import { SeoService } from '../../system/seo/seo.service';
import { NewsItemComponent } from '../news-item';
import { NewsService } from '../news.service';
import { NEWS_TAG_QUERY_PARAM, type NewsSummary } from '../news.types';
import { createSsrTaskRunner } from '../../../utils/ssr-task';

@Component({
  selector: 'app-news-list',
  standalone: true,
  imports: [
    InfiniteScrollDirective,
    NewsItemComponent,
    RouterLink,
    UiLoading,
    UiSkeleton,
  ],
  template: `
    <main class="mx-auto min-h-dvh w-full max-w-2xl">
      <header class="border-b border-gray-6 px-4 py-4">
        <div class="flex items-center gap-3">
          <span
            class="flex h-11 w-11 items-center justify-center border border-gray-6"
            ><i class="ph ph-newspaper text-xl text-blue-11"></i
          ></span>
          <div>
            <h1 class="text-2xl text-gray-12">
              @if (tag(); as current) {
                Notícias com <span class="text-blue-11">#{{ current }}</span>
              } @else {
                Notícias
              }
            </h1>
            <div class="flex flex-wrap items-center gap-2 text-sm text-gray-11">
              @if (tag()) {
                <a routerLink="/noticias" class="text-blue-11 hover:underline"
                  >Ver todas as notícias</a
                >
              } @else {
                <span>O que importa no mundo dos jogos.</span>
              }
              <span class="text-gray-10">·</span>
              <a
                routerLink="/politica-editorial"
                class="inline-flex items-center gap-1 rounded-full border border-gray-6 bg-gray-2/80 px-2 py-0.5 text-[11px] text-gray-11 hover:border-gray-5 hover:text-gray-12 transition-colors"
                title="Matérias produzidas com apoio de IA a partir de fontes públicas, sob responsabilidade editorial do Zetho."
              >
                <i class="ph ph-sparkle text-blue-11" aria-hidden="true"></i>
                <span>Com apoio de IA</span>
              </a>
            </div>
          </div>
        </div>
      </header>
      @if (tagChips().length) {
        <nav
          class="border-b border-gray-6 px-4 py-3"
          aria-label="Filtrar notícias por tag"
        >
          <ul class="flex gap-2 overflow-x-auto pb-1">
            <li class="shrink-0">
              <a
                routerLink="/noticias"
                class="inline-flex items-center rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                [class]="!tag() ? activeChip : idleChip"
                [attr.aria-current]="!tag() ? 'page' : null"
                >Todas</a
              >
            </li>
            @for (chip of tagChips(); track chip) {
              <li class="shrink-0">
                <a
                  routerLink="/noticias"
                  [queryParams]="{ tag: chip }"
                  class="inline-flex items-center rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  [class]="tag() === chip ? activeChip : idleChip"
                  [attr.aria-current]="tag() === chip ? 'page' : null"
                  >#{{ chip }}</a
                >
              </li>
            }
          </ul>
        </nav>
      }
      @if (loading()) {
        <div class="divide-y divide-gray-6">
          @for (item of [1, 2, 3, 4]; track item) {
            <div class="space-y-3 p-4">
              <ui-skeleton [height]="18"></ui-skeleton
              ><ui-skeleton [height]="14" [width]="70"></ui-skeleton>
            </div>
          }
        </div>
      } @else if (error()) {
        <div class="p-6 text-center text-gray-11">
          <p>Não foi possível carregar as notícias.</p>
          <button class="ui-secondary-btn mt-4" (click)="resetAndLoad()">
            Tentar novamente
          </button>
        </div>
      } @else if (items().length) {
        <div>
          @for (item of items(); track item.$id; let i = $index) {
            <div class="border-b border-gray-7 last:border-b-0">
              <app-news-item [news]="item" [index]="i + 1" />
            </div>
          }
        </div>
        <div
          uiInfiniteScroll
          [disabled]="loadingMore() || loadMoreError() || !hasMore()"
          rootMargin="600px"
          (scrolled)="loadMore()"
          class="flex min-h-8 items-center justify-center"
        >
          @if (loadingMore()) {
            <ui-loading [inline]="true" size="sm"></ui-loading>
          } @else if (loadMoreError()) {
            <button
              type="button"
              class="ui-secondary-btn my-4"
              (click)="retryLoadMore()"
            >
              Tentar carregar mais
            </button>
          }
        </div>
      } @else if (tag(); as current) {
        <div class="p-8 text-center text-gray-11">
          <p>Nenhuma notícia com #{{ current }}.</p>
          <a
            routerLink="/noticias"
            class="mt-2 inline-block text-blue-11 hover:underline"
            >Ver todas as notícias</a
          >
        </div>
      } @else {
        <div class="p-8 text-center text-gray-11">
          Nenhuma notícia publicada ainda.
        </div>
      }
    </main>
  `,
})
export class NewsListPage {
  private news = inject(NewsService);
  private seo = inject(SeoService);
  private route = inject(ActivatedRoute);
  private runAsSsrTask = createSsrTaskRunner();
  readonly activeChip = 'border-blue-9 bg-blue-3 text-blue-11';
  readonly idleChip =
    'border-gray-6 text-gray-11 hover:border-gray-7 hover:text-gray-12';
  items = signal<NewsSummary[]>([]);
  loading = signal(true);
  loadingMore = signal(false);
  error = signal(false);
  loadMoreError = signal(false);
  page = signal(1);
  hasMore = signal(false);
  popularTags = signal<string[]>([]);

  /** Tag do filtro, vinda da URL (`/noticias?tag=…`), já no servidor. */
  readonly tag = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => params.get(NEWS_TAG_QUERY_PARAM)?.trim() || null),
    ),
    { initialValue: null },
  );

  /** Tags em alta; a tag ativa aparece mesmo se não estiver entre elas. */
  readonly tagChips = computed(() => {
    const popular = this.popularTags();
    const current = this.tag();
    return current && !popular.includes(current)
      ? [current, ...popular]
      : popular;
  });

  /** Invalida respostas de um filtro anterior (inclusive A → B → A). */
  private generation = 0;

  constructor() {
    effect(() => {
      const tag = this.tag();
      untracked(() => {
        this.applySeo(tag);
        void this.resetAndLoad();
      });
    });
    void this.runAsSsrTask(() => this.loadPopularTags());
  }
  async resetAndLoad() {
    this.generation++;
    this.items.set([]);
    this.page.set(1);
    this.hasMore.set(false);
    this.loadingMore.set(false);
    this.loadMoreError.set(false);
    await this.load();
  }
  private load() {
    return this.runAsSsrTask(() => this.loadInternal());
  }

  private async loadInternal() {
    const generation = this.generation;
    const tag = this.tag() ?? undefined;
    this.loading.set(true);
    this.error.set(false);
    try {
      const response = await this.news.list({ page: 1, pageSize: 20, tag });
      if (generation !== this.generation) return;
      this.items.set(response.items);
      this.page.set(response.page);
      this.hasMore.set(response.hasMore);
    } catch {
      if (generation !== this.generation) return;
      this.error.set(true);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
  async loadMore() {
    if (!this.hasMore() || this.loadingMore() || this.loading()) return;
    const generation = this.generation;
    const tag = this.tag() ?? undefined;
    this.loadingMore.set(true);
    this.loadMoreError.set(false);
    try {
      const next = this.page() + 1;
      const response = await this.news.list({
        page: next,
        pageSize: 20,
        tag,
      });
      if (generation !== this.generation) return;
      this.items.update((items) => {
        const ids = new Set(items.map((item) => item.$id));
        return [...items, ...response.items.filter((item) => !ids.has(item.$id))];
      });
      this.page.set(next);
      this.hasMore.set(response.hasMore);
    } catch {
      if (generation === this.generation) this.loadMoreError.set(true);
    } finally {
      if (generation === this.generation) this.loadingMore.set(false);
    }
  }

  private async loadPopularTags() {
    try {
      const response = await this.news.popularTags(12);
      this.popularTags.set(response.items.map((item) => item.tag));
    } catch {
      // A faixa de tags é complementar: sem ela, a lista segue normal.
      this.popularTags.set([]);
    }
  }

  private applySeo(tag: string | null) {
    if (!tag) {
      this.seo.apply({
        title: 'Notícias — Zetho',
        description: 'Notícias de games selecionadas pelo Zetho.',
        canonical: '/noticias',
        robots: 'index,follow',
        ogType: 'website',
        twitterCard: 'summary',
      });
      return;
    }
    // Página de filtro: compartilhável e renderizada no servidor, mas fora do
    // índice para não competir com as notícias e com a listagem principal.
    this.seo.apply({
      title: `Notícias com #${tag} — Zetho`,
      description: `Notícias de games com a tag ${tag}, selecionadas pelo Zetho.`,
      canonical: `/noticias?${NEWS_TAG_QUERY_PARAM}=${encodeURIComponent(tag)}`,
      robots: 'noindex,follow',
      ogType: 'website',
      twitterCard: 'summary',
    });
  }

  retryLoadMore() {
    void this.loadMore();
  }
}
