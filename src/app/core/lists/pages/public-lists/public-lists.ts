import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DashboardService,
  PublicListItem,
  TrendingListItem,
} from '../../../dashboard/dashboard.service';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSkeleton } from '../../../../shared/ui/skeleton';

type PublicListCover = {
  gameName: string;
  gameCoverUrl: string;
};

const PAGE_SIZE = 12;
/** O ranking de listas em alta não é paginado na API; mostramos as primeiras. */
const TRENDING_LIMIT = 24;

/** `trending` é a visão padrão; `recent` fica em `?ordem=recentes`. */
export type PublicListsView = 'trending' | 'recent';

const VIEW_PARAM = 'ordem';
const RECENT_PARAM_VALUE = 'recentes';

function viewFromParam(value: string | null): PublicListsView {
  return value === RECENT_PARAM_VALUE ? 'recent' : 'trending';
}

function fromTrending(item: TrendingListItem): PublicListItem {
  return {
    ...item,
    author: item.author ?? null,
    latestAdditions: item.latestAdditions ?? [],
  };
}

@Component({
  selector: 'app-public-lists',
  standalone: true,
  imports: [UiFounderBadge, RouterLink, UiLoading, UiSkeleton],
  templateUrl: './public-lists.html',
})
export class PublicListsPage implements OnDestroy {
  private dashboardService = inject(DashboardService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private observer?: IntersectionObserver;
  /** Invalida respostas de uma visão anterior (inclusive Em alta → Recentes → Em alta). */
  private requestId = 0;

  readonly views: { id: PublicListsView; label: string }[] = [
    { id: 'trending', label: 'Em alta' },
    { id: 'recent', label: 'Recentes' },
  ];

  view = signal<PublicListsView>('trending');
  lists = signal<PublicListItem[]>([]);
  total = signal(0);
  page = signal(1);
  hasMore = signal(false);
  loading = signal(false);
  loadingMore = signal(false);
  error = signal<string | null>(null);

  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const next = viewFromParam(params.get(VIEW_PARAM));
        if (next === this.view() && this.requestId > 0) return;
        this.view.set(next);
        void this.loadInitial();
      });
    afterNextRender(() => this.setupInfiniteScroll());
  }

  selectView(next: PublicListsView) {
    if (next === this.view()) return;
    // A URL guarda a escolha para o voltar do navegador; a carga acontece na
    // assinatura dos parâmetros, que também cobre a navegação direta.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [VIEW_PARAM]: next === 'recent' ? RECENT_PARAM_VALUE : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  ngOnDestroy() {
    this.observer?.disconnect();
  }

  coversFor(list: PublicListItem): PublicListCover[] {
    if (list.coverImageUrls && list.coverImageUrls.length > 0) {
      return list.coverImageUrls.slice(0, 3).map((url) => ({
        gameName: list.title ?? '',
        gameCoverUrl: url,
      }));
    }
    return list.latestAdditions
      ? list.latestAdditions
          .map((item) => {
            try {
              const cover = JSON.parse(item) as Partial<PublicListCover>;
              return typeof cover.gameName === 'string' &&
                typeof cover.gameCoverUrl === 'string' &&
                cover.gameCoverUrl
                ? (cover as PublicListCover)
                : null;
            } catch {
              return null;
            }
          })
          .filter((cover): cover is PublicListCover => cover !== null)
          .slice(0, 3)
      : [];
  }

  async retry() {
    if (this.lists().length === 0) {
      await this.loadInitial();
      return;
    }

    await this.loadMore();
  }

  async loadMore() {
    if (
      this.view() !== 'recent' ||
      this.loading() ||
      this.loadingMore() ||
      !this.hasMore()
    )
      return;

    const requestId = this.requestId;
    this.loadingMore.set(true);
    this.error.set(null);
    const nextPage = this.page() + 1;

    try {
      const response = await this.dashboardService.getPublicLists(
        nextPage,
        PAGE_SIZE,
      );
      if (requestId !== this.requestId) return;
      const known = new Set(this.lists().map((list) => list.$id));
      this.lists.update((current) => [
        ...current,
        ...response.items.filter((list) => !known.has(list.$id)),
      ]);
      this.total.set(response.total);
      this.page.set(response.page);
      this.hasMore.set(response.hasMore);
    } catch (error) {
      if (requestId !== this.requestId) return;
      console.error(error);
      this.error.set('Não foi possível carregar mais listas.');
    } finally {
      if (requestId === this.requestId) this.loadingMore.set(false);
    }
  }

  private async loadInitial() {
    const requestId = ++this.requestId;
    const view = this.view();

    this.lists.set([]);
    this.total.set(0);
    this.page.set(1);
    this.hasMore.set(false);
    this.loadingMore.set(false);
    this.loading.set(true);
    this.error.set(null);

    try {
      if (view === 'trending') {
        const response =
          await this.dashboardService.getTrendingLists(TRENDING_LIMIT);
        if (requestId !== this.requestId) return;
        const items = response.items.map(fromTrending);
        this.lists.set(items);
        this.total.set(items.length);
      } else {
        const response = await this.dashboardService.getPublicLists(
          1,
          PAGE_SIZE,
        );
        if (requestId !== this.requestId) return;
        this.lists.set(response.items);
        this.total.set(response.total);
        this.page.set(response.page);
        this.hasMore.set(response.hasMore);
      }
    } catch (error) {
      if (requestId !== this.requestId) return;
      console.error(error);
      this.error.set(
        view === 'trending'
          ? 'Não foi possível carregar as listas em alta.'
          : 'Não foi possível carregar as listas públicas.',
      );
    } finally {
      if (requestId === this.requestId) this.loading.set(false);
    }
  }

  private setupInfiniteScroll() {
    const element = this.sentinel()?.nativeElement;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void this.loadMore();
      },
      { rootMargin: '600px' },
    );
    this.observer.observe(element);
  }
}
