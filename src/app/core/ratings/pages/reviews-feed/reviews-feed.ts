import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ReportAction } from '../../../../shared/app/safety/report-action';
import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import { InfiniteScrollDirective } from '../../../../shared/ui/infinite-scroll';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSkeleton } from '../../../../shared/ui/skeleton';
import { RelativeTimePipe } from '../../../../utils/pipes';
import { createSsrTaskRunner } from '../../../../utils/ssr-task';
import { FeedReviewContent, getReviewText } from '../../components/feed-review-content';
import { FeedReviewVotes } from '../../components/feed-review-votes';
import { ReviewSpoilerGate } from '../../components/review-spoiler-gate';
import {
  RatingFeedRow,
  RatingsFeedResponse,
  RatingsService,
} from '../../ratings.service';

const PAGE_SIZE = 12;

@Component({
  selector: 'app-reviews-feed',
  standalone: true,
  imports: [
    UiFounderBadge,
    FeedReviewContent,
    FeedReviewVotes,
    InfiniteScrollDirective,
    RelativeTimePipe,
    RouterLink,
    UiLoading,
    UiSkeleton,
    ReviewSpoilerGate,
    ReportAction,
  ],
  templateUrl: './reviews-feed.html',
})
export class ReviewsFeedPage {
  private readonly ratingsService = inject(RatingsService);
  private readonly document = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly runAsSsrTask = createSsrTaskRunner();

  readonly reviews = signal<RatingFeedRow[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly error = signal(false);
  readonly loadMoreError = signal(false);
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly hasMore = computed(() => this.page() < this.totalPages());

  constructor() {
    void this.loadInitial();
  }

  updateReviewVoteCount(reviewId: string, voteCount: number) {
    this.reviews.update((reviews) =>
      reviews.map((review) =>
        review.$id === reviewId ? { ...review, voteCount } : review,
      ),
    );
  }

  retry() {
    void this.loadInitial();
  }

  async loadMore() {
    if (
      this.loading() ||
      this.loadingMore() ||
      this.loadMoreError() ||
      !this.hasMore()
    ) {
      return;
    }

    this.loadingMore.set(true);
    const nextPage = this.page() + 1;

    try {
      const response = await this.loadReviewsPage(nextPage);
      this.reviews.update((reviews) =>
        this.mergeReviews(reviews, response.items),
      );
      this.page.set(response.page);
      this.totalPages.set(response.totalPages);
    } catch {
      this.loadMoreError.set(true);
    } finally {
      this.loadingMore.set(false);
    }
  }

  retryLoadMore() {
    this.loadMoreError.set(false);
    void this.loadMore();
  }

  authorInitial(review: RatingFeedRow) {
    return review.author?.gamertag.trim().charAt(0).toUpperCase() || 'Z';
  }

  private loadInitial() {
    return this.runAsSsrTask(async () => {
      this.loading.set(true);
      this.error.set(false);
      this.loadMoreError.set(false);

      try {
        const response = await this.loadReviewsPage(1);
        this.reviews.set(response.items);
        this.page.set(response.page);
        this.totalPages.set(response.totalPages);
      } catch {
        this.reviews.set([]);
        this.error.set(true);
      } finally {
        this.loading.set(false);
      }
    });
  }

  private async loadReviewsPage(page: number): Promise<RatingsFeedResponse> {
    for (;;) {
      const response = await this.ratingsService.getRatingsFeed(page, PAGE_SIZE);
      const items = response.items.filter(({ content }) =>
        content && getReviewText(this.document, this.sanitizer, content),
      );
      if (items.length > 0 || response.page >= response.totalPages) {
        return { ...response, items };
      }
      page = response.page + 1;
    }
  }

  private mergeReviews(
    current: RatingFeedRow[],
    incoming: RatingFeedRow[],
  ) {
    const ids = new Set(current.map((review) => review.$id));
    return [
      ...current,
      ...incoming.filter((review) => !ids.has(review.$id)),
    ];
  }
}
