import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs/operators';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { UiEmptyState } from '../../../../shared/ui/empty-state';
import { InfiniteScrollDirective } from '../../../../shared/ui/infinite-scroll';
import { UiLoading } from '../../../../shared/ui/loading';
import {
  UiSegmentedControl,
  UiSegmentOption,
} from '../../../../shared/ui/segmented-control';
import { UiSkeleton } from '../../../../shared/ui/skeleton';
import { RelativeTimePipe } from '../../../../utils/pipes';
import { createSsrTaskRunner } from '../../../../utils/ssr-task';
import { AuthStore } from '../../../auth/auth.store';
import { FeedReviewContent } from '../../../ratings/components/feed-review-content';
import { FeedReviewVotes } from '../../../ratings/components/feed-review-votes';
import { ReviewSpoilerGate } from '../../../ratings/components/review-spoiler-gate';
import {
  ProfileRatingsSort,
  RatingFeedRow,
  RatingsService,
} from '../../../ratings/ratings.service';
import { ProfileStore } from '../../../userProfiles/profile.store';

const PAGE_SIZE = 12;

/** Valor de `?ordem=` na URL ↔ ordenação da API. */
const SORT_PARAM: Record<ProfileRatingsSort, string | null> = {
  recent: null,
  top: 'votadas',
};

@Component({
  selector: 'app-profile-reviews',
  standalone: true,
  imports: [
    FeedReviewContent,
    FeedReviewVotes,
    InfiniteScrollDirective,
    RelativeTimePipe,
    ReviewSpoilerGate,
    RouterLink,
    UiEmptyState,
    UiLoading,
    UiSegmentedControl,
    UiSkeleton,
  ],
  templateUrl: './reviews.html',
})
export class ProfileReviewsPage {
  readonly sortOptions: UiSegmentOption<ProfileRatingsSort>[] = [
    { id: 'recent', label: 'Recentes' },
    { id: 'top', label: 'Mais votadas' },
  ];

  private readonly ratingsService = inject(RatingsService);
  private readonly profileStore = inject(ProfileStore);
  private readonly authStore = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly runAsSsrTask = createSsrTaskRunner();

  readonly reviews = signal<RatingFeedRow[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly error = signal(false);
  readonly loadMoreError = signal(false);
  readonly page = signal(1);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly hasMore = computed(() => this.page() < this.totalPages());

  readonly sort = toSignal(
    this.route.queryParamMap.pipe(
      map((params): ProfileRatingsSort =>
        params.get('ordem') === SORT_PARAM.top ? 'top' : 'recent',
      ),
    ),
    { initialValue: 'recent' as ProfileRatingsSort },
  );

  readonly itsMe = computed(
    () =>
      !!this.profileStore.current() &&
      this.authStore.profile()?.$id === this.profileStore.current()?.$id,
  );

  readonly gamertag = computed(
    () => this.profileStore.current()?.gamertag ?? 'Este jogador',
  );

  /** Invalida respostas antigas ao trocar perfil, ordenação ou sessão (inclusive A → B → A). */
  private generation = 0;
  private loadedKey: string | null = null;
  private request: { profileId: string; sort: ProfileRatingsSort } | null =
    null;

  constructor(layoutStore: ProfileLayoutStore) {
    layoutStore.sidebarComponent.set(null);

    effect(() => {
      const profileId = this.profileStore.current()?.$id ?? null;
      const sort = this.sort();
      const viewer = this.authStore.user()?.$id ?? null;
      if (!profileId) return;
      const key = JSON.stringify([profileId, sort, viewer]);
      untracked(() => {
        if (key === this.loadedKey) return;
        void this.loadInitial(profileId, sort, key);
      });
    });
  }

  setSort(sort: ProfileRatingsSort) {
    if (sort === this.sort()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ordem: SORT_PARAM[sort] },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  retry() {
    const request = this.request;
    if (!request) return;
    void this.loadInitial(request.profileId, request.sort, this.loadedKey);
  }

  async loadMore() {
    const request = this.request;
    if (
      !request ||
      this.loading() ||
      this.loadingMore() ||
      this.loadMoreError() ||
      !this.hasMore()
    ) {
      return;
    }

    const generation = this.generation;
    this.loadingMore.set(true);
    try {
      const response = await this.ratingsService.getProfileRatings(
        request.profileId,
        this.page() + 1,
        PAGE_SIZE,
        request.sort,
      );
      if (generation !== this.generation) return;
      this.reviews.update((current) => {
        const ids = new Set(current.map((review) => review.$id));
        return [
          ...current,
          ...response.items.filter((review) => !ids.has(review.$id)),
        ];
      });
      this.page.set(response.page);
      this.total.set(response.total);
      this.totalPages.set(response.totalPages);
    } catch {
      if (generation === this.generation) this.loadMoreError.set(true);
    } finally {
      if (generation === this.generation) this.loadingMore.set(false);
    }
  }

  retryLoadMore() {
    this.loadMoreError.set(false);
    void this.loadMore();
  }

  updateReviewVoteCount(reviewId: string, voteCount: number) {
    this.reviews.update((reviews) =>
      reviews.map((review) =>
        review.$id === reviewId ? { ...review, voteCount } : review,
      ),
    );
  }

  private loadInitial(
    profileId: string,
    sort: ProfileRatingsSort,
    key: string | null,
  ) {
    const generation = ++this.generation;
    this.loadedKey = key;
    this.request = { profileId, sort };
    this.reviews.set([]);
    this.page.set(1);
    this.total.set(0);
    this.totalPages.set(0);
    this.loading.set(true);
    this.loadingMore.set(false);
    this.error.set(false);
    this.loadMoreError.set(false);

    return this.runAsSsrTask(async () => {
      try {
        const response = await this.ratingsService.getProfileRatings(
          profileId,
          1,
          PAGE_SIZE,
          sort,
        );
        if (generation !== this.generation) return;
        this.reviews.set(response.items);
        this.page.set(response.page);
        this.total.set(response.total);
        this.totalPages.set(response.totalPages);
      } catch {
        if (generation !== this.generation) return;
        this.error.set(true);
      } finally {
        if (generation === this.generation) this.loading.set(false);
      }
    });
  }
}
