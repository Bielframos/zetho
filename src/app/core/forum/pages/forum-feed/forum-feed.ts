import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import {
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  RESPONSE_INIT,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { FeedReviewContent } from '../../../ratings/components/feed-review-content';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { SeoService } from '../../../system/seo/seo.service';
import { ZCoinsService } from '../../../zCoins/zcoins.service';
import {
  UiCombobox,
  UiComboboxOption,
  UiComboboxSearch,
} from '../../../../shared/ui/combobox/combobox';
import { InfiniteScrollDirective } from '../../../../shared/ui/infinite-scroll';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiTextComposer } from '../../../../shared/ui/text-composer/text-composer';
import { RichTextEditorComponent } from '../../../../shared/ui/rich-text-editor/rich-text-editor';
import { UiSkeleton } from '../../../../shared/ui/skeleton';
import { RelativeTimePipe } from '../../../../utils/pipes';
import { safeLocalStorage } from '../../../../utils/platform-storage';
import { createSsrTaskRunner } from '../../../../utils/ssr-task';
import { ForumLinks } from '../../forum-links';
import { ForumMentions } from '../../forum-mentions';
import { ForumService } from '../../forum.service';
import {
  checkForumContent,
  FORUM_POST_MAX_LENGTH,
  ForumLengthCounter,
  forumPlainText,
} from '../../forum-limits';
import { ForumGameSummary, ForumPostItem, ForumSort } from '../../forum.types';

const PAGE_SIZE = 12;

interface ForumPostDraft {
  title: string;
  content: string;
  game: ForumGameSummary | null;
}

@Component({
  selector: 'app-forum-feed',
  standalone: true,
  imports: [UiFounderBadge,
    CommonModule,
    FormsModule,
    RouterLink,
    FeedReviewContent,
    InfiniteScrollDirective,
    RelativeTimePipe,
    RichTextEditorComponent,
    UiTextComposer,
    ForumLinks,
    UiCombobox,
    UiLoading,
    UiSkeleton,
    ForumLengthCounter,
  ],
  templateUrl: './forum-feed.html',
})
export class ForumFeedPage implements OnDestroy {
  readonly authStore = inject(AuthStore);
  readonly composerError = signal('');
  readonly mentions = inject(ForumMentions);
  private readonly forumService = inject(ForumService);
  private readonly gameService = inject(GameService);
  private readonly notification = inject(NotificationStore);
  private readonly seo = inject(SeoService);
  private readonly zCoinsService = inject(ZCoinsService);
  private readonly route = inject(ActivatedRoute);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  readonly pageParam = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => {
        const value = Number(params.get('page') ?? 1);
        return Number.isSafeInteger(value) && value > 0 && value <= 10000
          ? value
          : 1;
      }),
    ),
    { initialValue: 1 },
  );
  private readonly router = inject(Router);
  private readonly runAsSsrTask = createSsrTaskRunner();

  private readonly searchedGamesById = new Map<string, ForumGameSummary>();
  private requestGeneration = 0;

  readonly posts = signal<ForumPostItem[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly hasMore = computed(() => this.page() < this.totalPages());

  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly error = signal(false);
  readonly loadMoreError = signal(false);

  readonly sort = signal<ForumSort>('recent');
  readonly activeGame = signal<ForumGameSummary | null>(null);
  readonly filterGameOptions = signal<UiComboboxOption[]>([]);

  readonly composerOpen = signal(false);
  readonly submittingPost = signal(false);
  readonly postTitle = signal('');
  readonly postContent = signal('');
  readonly selectedPostGames = signal<UiComboboxOption[]>([]);

  readonly votingPostIds = signal<Set<string>>(new Set());

  readonly gameSlugParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('jogo'))),
    { initialValue: null },
  );

  readonly createParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('criar'))),
    { initialValue: null },
  );

  private readonly viewerKey = computed(() =>
    JSON.stringify([
      this.authStore.user()?.$id ?? null,
      this.authStore.profile()?.$id ?? null,
    ]),
  );

  private readonly draftKey = computed(() => {
    const userId = this.authStore.user()?.$id;
    const profileId = this.authStore.profile()?.$id;
    return userId && profileId
      ? `zetho:forum-post-draft:${this.viewerKey()}`
      : null;
  });
  private readonly draftSession = computed(() =>
    JSON.stringify([this.draftKey(), this.authStore.sessionVersion()]),
  );
  private readonly composerSession = signal<string | null>(null);
  private destroyed = false;

  readonly canShowComposer = computed(() => {
    const session = this.draftSession();
    return this.composerOpen() && this.composerSession() === session;
  });

  readonly postContentCheck = computed(() =>
    checkForumContent(this.postContent(), FORUM_POST_MAX_LENGTH),
  );

  readonly canSubmitPost = computed(() => {
    const titleLen = this.postTitle().trim().length;
    return (
      !this.submittingPost() &&
      titleLen >= 3 &&
      titleLen <= 255 &&
      this.postContentCheck().valid
    );
  });

  readonly searchGames: UiComboboxSearch = async (query) => {
    const response = await this.gameService.searchGame(query, { pageSize: 6 });
    return response.rows.map((game) => {
      const summary: ForumGameSummary = {
        $id: game.$id,
        name: game.name,
        slug: game.slug,
        coverUrl: game.coverUrl ?? null,
        releaseYear: game.releaseYear ? String(game.releaseYear) : null,
      };
      this.searchedGamesById.set(game.$id, summary);
      return {
        id: game.$id,
        label: game.name,
        description: game.releaseYear ? String(game.releaseYear) : undefined,
        imageUrl: game.coverUrl,
        imageShape: 'cover',
      };
    });
  };

  constructor() {
    this.applyFeedSeo(null);

    effect(() => {
      const selected = this.filterGameOptions()[0];
      if (!selected) return;

      const gameSummary = this.searchedGamesById.get(selected.id);
      untracked(() => {
        this.filterGameOptions.set([]);
        if (gameSummary?.slug) {
          void this.router.navigate(['/forum'], {
            queryParams: { jogo: gameSummary.slug },
          });
        } else {
          this.activeGame.set({
            $id: selected.id,
            name: selected.label,
            slug: '',
            coverUrl: selected.imageUrl ?? null,
            releaseYear: selected.description ?? null,
          });
          void this.loadInitial();
        }
      });
    });

    effect(() => {
      const gameSlug = this.gameSlugParam();
      this.pageParam();
      const sort = this.sort();
      this.viewerKey();

      untracked(() => {
        void this.loadInitial({ gameSlug, sort });
      });
    });

    effect(() => {
      const session = this.draftSession();
      untracked(() => {
        if (this.composerSession() !== session) {
          this.composerOpen.set(false);
          this.composerError.set('');
          this.submittingPost.set(false);
          this.clearComposerFields();
          this.composerSession.set(null);
        }
      });

      const shouldOpenCreate = this.createParam() === '1';
      const canOpen = this.draftKey() !== null;
      if (shouldOpenCreate && canOpen) {
        untracked(() => {
          this.openComposer();
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.requestGeneration++;
    this.seo.clearJsonLd('forum-feed');
  }

  setSort(nextSort: ForumSort): void {
    if (this.sort() === nextSort) return;
    this.sort.set(nextSort);
  }

  clearGameFilter(): void {
    this.activeGame.set(null);
    this.filterGameOptions.set([]);
    if (this.gameSlugParam()) {
      void this.router.navigate(['/forum'], { queryParams: {} });
    } else {
      void this.loadInitial({ gameSlug: null, sort: this.sort() });
    }
  }

  toggleComposer(): void {
    if (this.canShowComposer()) {
      this.closeComposer();
    } else {
      this.openComposer();
    }
  }

  openComposer(): void {
    const key = this.draftKey();
    if (!key || this.canShowComposer()) return;

    const session = this.draftSession();
    if (this.composerSession() !== session) {
      this.submittingPost.set(false);
      this.composerError.set('');
      this.clearComposerFields();
      this.composerSession.set(session);
      const draft = this.readDraft(key);
      if (draft) {
        this.postTitle.set(draft.title);
        this.postContent.set(draft.content);
        if (draft.game) this.selectComposerGame(draft.game);
      }
    }

    const active = this.activeGame();
    if (active) this.prefillGame(active);
    this.composerOpen.set(true);
  }

  private prefillGame(game: ForumGameSummary): void {
    if (this.selectedPostGames().length || this.postTitle() || this.postContent()) {
      return;
    }
    this.selectComposerGame(game);
  }

  private selectComposerGame(game: ForumGameSummary): void {
    this.searchedGamesById.set(game.$id, game);
    this.selectedPostGames.set([
      {
        id: game.$id,
        label: game.name,
        description: game.releaseYear ?? undefined,
        imageUrl: game.coverUrl ?? undefined,
        imageShape: 'cover',
      },
    ]);
  }

  closeComposer(): void {
    if (this.submittingPost()) return;
    this.composerError.set('');
    this.composerOpen.set(false);
  }

  discardDraft(): void {
    if (!this.canEditDraft()) return;
    const key = this.draftKey();
    if (key) safeLocalStorage.removeItem(key);
    this.clearComposerFields();
    this.closeComposer();
  }

  onPostTitleChange(title: string): void {
    if (!this.canEditDraft()) return;
    this.postTitle.set(title);
    this.saveDraft();
  }

  onEditorContentChange(html: string): void {
    if (!this.canEditDraft()) return;
    this.postContent.set(html);
    this.saveDraft();
  }

  onPostGameChange(options: UiComboboxOption[]): void {
    if (!this.canEditDraft()) return;
    this.selectedPostGames.set(options);
    this.saveDraft();
  }

  private canEditDraft(): boolean {
    return !this.destroyed && this.canShowComposer() && !this.submittingPost();
  }

  private clearComposerFields(): void {
    this.selectedPostGames.set([]);
    this.postTitle.set('');
    this.postContent.set('');
  }

  private readDraft(key: string): ForumPostDraft | null {
    const saved = safeLocalStorage.getItem(key);
    if (!saved) return null;
    try {
      const draft: ForumPostDraft = JSON.parse(saved);
      if (typeof draft?.title !== 'string' || typeof draft.content !== 'string') {
        return null;
      }
      const game = draft.game;
      if (
        game !== null &&
        (!game ||
          typeof game.$id !== 'string' ||
          !game.$id ||
          typeof game.name !== 'string' ||
          typeof game.slug !== 'string' ||
          (game.coverUrl !== null && typeof game.coverUrl !== 'string') ||
          (game.releaseYear !== null && typeof game.releaseYear !== 'string'))
      ) {
        return null;
      }
      return draft;
    } catch {
      return null;
    }
  }

  private composerGame(): ForumGameSummary | null {
    const selected = this.selectedPostGames()[0];
    if (!selected) return null;
    return this.searchedGamesById.get(selected.id) ?? {
      $id: selected.id,
      name: selected.label,
      slug: '',
      coverUrl: selected.imageUrl ?? null,
      releaseYear: selected.description ?? null,
    };
  }

  private composerDraft(): ForumPostDraft {
    return {
      title: this.postTitle(),
      content: this.postContent(),
      game: this.composerGame(),
    };
  }

  private saveDraft(): void {
    const key = this.draftKey();
    if (!key) return;
    const draft = this.composerDraft();
    if (draft.title || draft.content || draft.game) {
      safeLocalStorage.setItem(key, JSON.stringify(draft));
    } else {
      safeLocalStorage.removeItem(key);
    }
  }

  async submitPost(event: Event): Promise<void> {
    event.preventDefault();
    const key = this.draftKey();
    if (!key || !this.canEditDraft() || !this.canSubmitPost()) return;

    const session = this.draftSession();
    const isCurrentSession = () => !this.destroyed && session === this.draftSession();
    const draft = this.composerDraft();
    const submittedDraft = JSON.stringify(draft);
    const gameSummary = draft.game;
    const gameId = gameSummary?.$id ?? null;
    const title = this.postTitle().trim();
    const content = this.postContent().trim();

    this.composerError.set('');
    this.submittingPost.set(true);
    try {
      const created = await this.forumService.createPost(
        { gameId, title, content },
        isCurrentSession,
      );

      if (safeLocalStorage.getItem(key) === submittedDraft) {
        safeLocalStorage.removeItem(key);
        if (
          !this.destroyed &&
          this.draftKey() === key &&
          !isCurrentSession() &&
          !this.submittingPost() &&
          JSON.stringify(this.composerDraft()) === submittedDraft
        ) {
          this.clearComposerFields();
          this.closeComposer();
        }
      }
      if (!isCurrentSession()) return;

      void this.zCoinsService
        .applyInput('engaged', created.$id)
        .catch(() => undefined);

      const profile = this.authStore.profile();
      const activeGame = this.activeGame();

      const optimisticPost: ForumPostItem = {
        $id: created.$id,
        $createdAt: created.$createdAt ?? new Date().toISOString(),
        $updatedAt: created.$updatedAt,
        gameId,
        title: created.title ?? title,
        slug: created.slug ?? created.$id,
        content: created.content ?? content,
        excerpt: this.extractPlainText(created.content ?? content).slice(
          0,
          240,
        ),
        parentId: null,
        depth: 0,
        voteCount: created.voteCount ?? 0,
        replyCount: 0,
        viewerVote: null,
        author: profile
          ? {
              $id: profile.$id,
              gamertag: profile.gamertag,
              avatarUrl: profile.avatarUrl ?? null,
            }
          : null,
        game: gameSummary,
      };

      if (!activeGame || activeGame.$id === gameId) {
        this.requestGeneration += 1;
        this.loading.set(false);
        this.loadingMore.set(false);
        this.posts.update((current) => [
          optimisticPost,
          ...current.filter((item) => item.$id !== optimisticPost.$id),
        ]);
        this.total.update((count) => count + 1);
      }

      this.clearComposerFields();
      this.composerOpen.set(false);
      this.notification.show({
        message: 'Publicação criada no Fórum!',
        type: 'success',
      });
    } catch (error) {
      if (!isCurrentSession()) return;
      this.composerError.set('Não foi possível publicar a discussão. Tente novamente.');
      this.notification.show({
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível criar a publicação.',
        type: 'error',
      });
    } finally {
      if (isCurrentSession()) this.submittingPost.set(false);
    }
  }

  async votePost(post: ForumPostItem, operation: 'up' | 'down'): Promise<void> {
    if (!this.authStore.isAuthenticated()) {
      this.notification.show({
        message: 'Entre na sua conta para votar nas discussões.',
        type: 'info',
      });
      return;
    }
    if (this.votingPostIds().has(post.$id)) return;

    const prevVote = post.viewerVote;
    const nextVote = prevVote === operation ? null : operation;
    const prevVoteCount = post.voteCount ?? 0;

    let delta = 0;
    if (!prevVote) {
      delta = operation === 'up' ? 1 : -1;
    } else if (prevVote === operation) {
      delta = operation === 'up' ? -1 : 1;
    } else {
      delta = operation === 'up' ? 2 : -2;
    }

    this.votingPostIds.update((set) => new Set(set).add(post.$id));
    this.posts.update((items) =>
      items.map((item) =>
        item.$id === post.$id
          ? {
              ...item,
              viewerVote: nextVote,
              voteCount: Math.max(0, prevVoteCount + delta),
            }
          : item,
      ),
    );

    try {
      const result = await this.forumService.voteComment(post.$id, nextVote);
      this.posts.update((items) =>
        items.map((item) =>
          item.$id === post.$id
            ? {
                ...item,
                viewerVote: result.viewerVote,
                voteCount: result.voteCount,
              }
            : item,
        ),
      );
    } catch {
      this.posts.update((items) =>
        items.map((item) =>
          item.$id === post.$id
            ? {
                ...item,
                viewerVote: prevVote,
                voteCount: prevVoteCount,
              }
            : item,
        ),
      );
      this.notification.show({
        message: 'Não foi possível registrar seu voto.',
        type: 'error',
      });
    } finally {
      this.votingPostIds.update((set) => {
        const next = new Set(set);
        next.delete(post.$id);
        return next;
      });
    }
  }

  retry(): void {
    void this.loadInitial({
      gameSlug: this.gameSlugParam(),
      sort: this.sort(),
    });
  }

  async loadMore(): Promise<void> {
    if (
      this.loading() ||
      this.loadingMore() ||
      this.loadMoreError() ||
      !this.hasMore()
    ) {
      return;
    }

    const generation = this.requestGeneration;
    const nextPage = this.page() + 1;
    const gameSlug = this.gameSlugParam();
    const activeGameId = !gameSlug ? this.activeGame()?.$id : undefined;
    const sort = this.sort();

    this.loadingMore.set(true);
    this.loadMoreError.set(false);

    try {
      const response = await this.forumService.getPosts({
        page: nextPage,
        pageSize: PAGE_SIZE,
        gameSlug: gameSlug ?? undefined,
        gameId: activeGameId,
        sort,
      });

      if (generation !== this.requestGeneration) return;

      this.posts.update((current) => this.mergePosts(current, response.items));
      this.page.set(response.page);
      this.totalPages.set(response.totalPages);
      this.total.set(response.total);
    } catch {
      if (generation === this.requestGeneration) {
        this.loadMoreError.set(true);
      }
    } finally {
      if (generation === this.requestGeneration) {
        this.loadingMore.set(false);
      }
    }
  }

  retryLoadMore(): void {
    this.loadMoreError.set(false);
    void this.loadMore();
  }

  authorInitial(post: ForumPostItem): string {
    return post.author?.gamertag?.trim().charAt(0).toUpperCase() || 'Z';
  }

  private loadInitial(
    opts: { gameSlug?: string | null; sort?: ForumSort } = {},
  ): Promise<void> {
    return this.runAsSsrTask(async () => {
      const generation = ++this.requestGeneration;
      const gameSlug =
        opts.gameSlug !== undefined ? opts.gameSlug : this.gameSlugParam();
      const activeGameId = !gameSlug ? this.activeGame()?.$id : undefined;
      const sort = opts.sort ?? this.sort();

      this.loading.set(true);
      this.loadingMore.set(false);
      this.error.set(false);
      this.loadMoreError.set(false);

      try {
        const response = await this.forumService.getPosts({
          page: this.pageParam(),
          pageSize: PAGE_SIZE,
          gameSlug: gameSlug ?? undefined,
          gameId: activeGameId,
          sort,
        });

        if (generation !== this.requestGeneration) return;

        this.posts.set(response.items);
        this.total.set(response.total);
        this.page.set(response.page);
        this.totalPages.set(response.totalPages);

        const resolvedGame = response.game ?? response.selectedGame ?? null;

        if (gameSlug) {
          this.activeGame.set(resolvedGame);
          if (resolvedGame && this.createParam() === '1' && this.canEditDraft()) {
            this.prefillGame(resolvedGame);
          }
        } else if (!activeGameId) {
          this.activeGame.set(null);
        }

        this.applyFeedSeo(resolvedGame);
        if (!response.items.length && this.pageParam() > 1) {
          this.seo.apply({ robots: 'noindex,follow' });
          if (this.response) this.response.status = 404;
        }
      } catch {
        if (generation !== this.requestGeneration) return;
        this.posts.set([]);
        this.error.set(true);
        this.seo.apply({
          title: 'Fórum indisponível — Zetho',
          description: 'Tente novamente mais tarde.',
          robots: 'noindex,follow',
        });
        this.seo.clearJsonLd('forum-feed');
        if (this.response) {
          this.response.status = 503;
          this.response.headers = { 'Cache-Control': 'no-store' };
        }
      } finally {
        if (generation === this.requestGeneration) {
          this.loading.set(false);
        }
      }
    });
  }

  private applyFeedSeo(game: ForumGameSummary | null): void {
    const title = game
      ? `Fórum de ${game.name} — Discussões na Comunidade | Zetho`
      : 'Fórum da Comunidade — Discussões sobre Jogos | Zetho';
    const description = game
      ? `Participe das discussões, teorias e dicas da comunidade sobre ${game.name} no Fórum do Zetho.`
      : 'Debata teorias, dicas, análises e experiências sobre seus jogos favoritos no Fórum da comunidade Zetho.';
    const canonical = game?.slug
      ? `/forum?jogo=${encodeURIComponent(game.slug)}`
      : '/forum';

    this.seo.apply({
      title,
      description,
      canonical:
        this.pageParam() > 1 ? `/forum?page=${this.pageParam()}` : '/forum',
      robots: game ? 'noindex,follow' : 'index,follow',
      ogType: 'website',
      ogImage: game?.coverUrl ?? undefined,
    });

    this.seo.setJsonLd('forum-feed', {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: this.seo.toAbsoluteUrl(canonical),
      inLanguage: 'pt-BR',
      isPartOf: {
        '@type': 'WebSite',
        name: 'Zetho',
        url: this.seo.toAbsoluteUrl('/'),
      },
    });
  }

  private mergePosts(
    current: ForumPostItem[],
    incoming: ForumPostItem[],
  ): ForumPostItem[] {
    const ids = new Set(current.map((item) => item.$id));
    return [...current, ...incoming.filter((item) => !ids.has(item.$id))];
  }

  private extractPlainText(value: string): string {
    return forumPlainText(value);
  }
}
