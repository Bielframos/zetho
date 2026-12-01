import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { UiStatusIcon } from '../../../../zEntries/status-picker/status-icon';
import { UiSelect, UiSelectOption } from '../../../../../shared/ui/select';
import { UiLoading } from '../../../../../shared/ui/loading';
import { UiEmptyState } from '../../../../../shared/ui/empty-state';
import { UiGameCard } from '../../../../../shared/ui/game-card/game-card';
import { InfiniteScrollDirective } from '../../../../../shared/ui/infinite-scroll';
import { ZEntriesController } from '../../../../zEntries/zEntries.controller';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProfileStore } from '../../../../userProfiles/profile.store';
import { GameRepository } from '../../../../games/games.repository';
import type { GameRow } from '../../../../../types';
import { UiShareModal } from '../../../../share/share-modal';
import type { ShareLibraryData } from '../../../../share/share.types';

/** O cartão da biblioteca mostra no máximo 8 capas. */
const LIBRARY_SHARE_COVERS = 8;

const SUGGESTED_GAME_SLUGS = [
  'battlefield-6',
  'valorant',
  'counter-strike-2',
  'ea-sports-fc-26',
  'call-of-duty-warzone--2',
] as const;

@Component({
  selector: 'ui-proflie-entries',
  standalone: true,
  imports: [UiLoading, UiEmptyState, UiGameCard, RouterLink, InfiniteScrollDirective, UiSelect, UiShareModal, UiStatusIcon],
  templateUrl: './profile-entries.html',
  host: { class: 'block' },
})
export class UiUserLibGrid {
  private gameRepository = inject(GameRepository);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly groupingOptions: UiSelectOption[] = [
    { value: 'none', label: 'Recentes · sem agrupamento' },
    { value: 'release-year', label: 'Ano de lançamento' },
    { value: 'alphabetical', label: 'Nome (A–Z)' },
  ];

  changeGrouping(group: string) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { group },
      queryParamsHandling: 'merge',
    });
  }

  /** Status da biblioteca, na ordem de sempre, com o total de cada um. */
  readonly statusItems = computed(() => {
    const profile = this.profileStore.current();
    return [
      { key: 'completed', label: 'Zerados', count: profile?.totalsCompleted ?? 0 },
      { key: 'backlog', label: 'Biblioteca', count: profile?.totalsBacklog ?? 0 },
      { key: 'playing', label: 'Jogando', count: profile?.totalsPlaying ?? 0 },
      { key: 'dropped', label: 'Dropados', count: profile?.totalsDropped ?? 0 },
      { key: 'wishlist', label: 'Lista de desejos', count: profile?.totalsWishlist ?? 0 },
    ];
  });

  private suggestionLoadedForProfile: string | null = null;

  readonly controller = inject(ZEntriesController);
  readonly profileStore = inject(ProfileStore);
  readonly suggestedGame = signal<GameRow | null>(null);
  readonly loadingSuggestion = signal(false);
  readonly skeletonSlots = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  /**
   * Cartão "Biblioteca" para o dono do perfil: totais do perfil e as capas que
   * estão na aba aberta. Nulo para visitantes ou biblioteca ainda vazia.
   */
  private readonly libraryShare = viewChild<UiShareModal>('libraryShare');

  openLibraryShare() {
    this.libraryShare()?.open();
  }

  readonly libraryShareData = computed<ShareLibraryData | null>(() => {
    const profile = this.profileStore.current();
    if (!profile || !this.profileStore.itsMe()) return null;
    const counts = {
      completed: profile.totalsCompleted ?? 0,
      playing: profile.totalsPlaying ?? 0,
      dropped: profile.totalsDropped ?? 0,
      wishlist: profile.totalsWishlist ?? 0,
    };
    const covers = this.controller
      .entries()
      .map((entry) => entry.game?.coverUrl)
      .filter((url): url is string => !!url)
      .slice(0, LIBRARY_SHARE_COVERS);
    const total =
      counts.completed +
      counts.playing +
      counts.dropped +
      counts.wishlist +
      (profile.totalsBacklog ?? 0);
    if (total === 0 && covers.length === 0) return null;
    return {
      kind: 'library',
      author: { gamertag: profile.gamertag, avatarUrl: profile.avatarUrl ?? null },
      covers,
      counts,
    };
  });

  constructor() {
    effect(() => {
      const profile = this.profileStore.current();
      const shouldLoadSuggestion =
        this.profileStore.itsMe() &&
        !this.controller.initialLoading() &&
        this.controller.loaded() &&
        !this.controller.loadingMore() &&
        !this.controller.errors()['loadMore'] &&
        this.controller.entries().length === 0;

      if (
        !profile ||
        !shouldLoadSuggestion ||
        this.suggestionLoadedForProfile === profile.$id
      ) {
        return;
      }

      this.suggestionLoadedForProfile = profile.$id;
      void this.loadSuggestion();
    });
  }

  private async loadSuggestion() {
    this.loadingSuggestion.set(true);

    try {
      const games = await this.gameRepository.findBySlugs(
        [...SUGGESTED_GAME_SLUGS],
        ['$id', 'name', 'slug', 'releaseYear', 'releaseDate', 'coverUrl'],
      );

      if (games.length === 0) return;

      const randomIndex = Math.floor(Math.random() * games.length);
      this.suggestedGame.set(games[randomIndex]);
    } catch {
      this.suggestedGame.set(null);
    } finally {
      this.loadingSuggestion.set(false);
    }
  }
}
