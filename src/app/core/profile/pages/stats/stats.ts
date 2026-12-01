import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { UiEmptyState } from '../../../../shared/ui/empty-state';
import { UiSkeleton } from '../../../../shared/ui/skeleton';
import { createSsrTaskRunner } from '../../../../utils/ssr-task';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import {
  StatsBarItem,
  StatsColumnItem,
  StatsPoint,
  StatsSliceItem,
  UiStatsBarList,
  UiStatsColumns,
  UiStatsDonut,
  UiStatsLine,
  UiStatsStackedBar,
} from '../../stats/stats-charts';
import {
  describePlaytime,
  formatCount,
  formatPlaytime,
  formatRating,
  plural,
  ratingLabel,
} from '../../stats/stats-format';
import { ProfileStatsService } from '../../stats/profile-stats.service';
import type { ProfileStats } from '../../stats/profile-stats.types';

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

@Component({
  selector: 'app-profile-stats',
  standalone: true,
  imports: [
    UiEmptyState,
    UiSkeleton,
    UiStatsBarList,
    UiStatsColumns,
    UiStatsDonut,
    UiStatsLine,
    UiStatsStackedBar,
  ],
  templateUrl: './stats.html',
})
export class ProfileStatsPage {
  private readonly service = inject(ProfileStatsService);
  private readonly profileStore = inject(ProfileStore);
  private readonly authStore = inject(AuthStore);
  private readonly runAsSsrTask = createSsrTaskRunner();

  readonly stats = signal<ProfileStats | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly formatCount = formatCount;
  readonly plural = plural;

  readonly itsMe = computed(
    () =>
      !!this.profileStore.current() &&
      this.authStore.profile()?.$id === this.profileStore.current()?.$id,
  );
  readonly gamertag = computed(
    () => this.profileStore.current()?.gamertag ?? 'Este jogador',
  );

  readonly isEmpty = computed(() => {
    const stats = this.stats();
    return !!stats && stats.totals.games === 0 && stats.ratings.count === 0;
  });

  readonly highlights = computed(() => {
    const stats = this.stats();
    if (!stats) return [];
    const { totals, ratings } = stats;
    return [
      {
        key: 'hours',
        label: 'Horas jogadas',
        value: formatPlaytime(totals.playtimeMinutes),
        description: describePlaytime(totals.playtimeMinutes),
        hint: totals.gamesWithPlaytime
          ? `em ${plural(totals.gamesWithPlaytime, 'jogo', 'jogos')}`
          : 'sem tempo informado',
      },
      {
        key: 'completed',
        label: 'Zerados',
        value: formatCount(totals.completed),
        description: plural(totals.completed, 'jogo', 'jogos'),
        hint: totals.replays
          ? `${plural(totals.replays, 'rejogada', 'rejogadas')}`
          : `de ${plural(totals.games, 'jogo', 'jogos')}`,
      },
      {
        key: 'average',
        label: 'Nota média',
        value: ratings.average === null ? '—' : formatRating(ratings.average),
        description:
          ratings.average === null
            ? 'sem avaliações'
            : `${formatRating(ratings.average)} de 5`,
        hint: plural(ratings.count, 'avaliação', 'avaliações'),
      },
      {
        key: 'playing',
        label: 'Jogando agora',
        value: formatCount(totals.playing),
        description: plural(totals.playing, 'jogo', 'jogos'),
        hint: `${formatCount(totals.dropped)} ${totals.dropped === 1 ? 'dropado' : 'dropados'}`,
      },
    ];
  });

  /** Série cronológica contínua: anos sem zerados entram com 0 para o tempo não encolher. */
  readonly years = computed<StatsPoint[]>(() => {
    const byYear = new Map(
      (this.stats()?.completedByYear ?? []).map((item) => [item.year, item.count]),
    );
    if (!byYear.size) return [];
    const years = [...byYear.keys()];
    const first = Math.min(...years);
    const last = Math.max(...years);
    const span = last - first < 40 ? range(first, last) : years.sort((a, b) => a - b);
    return span.map((year) => {
      const count = byYear.get(year) ?? 0;
      return {
        key: String(year),
        label: String(year),
        value: count,
        description: `${year}: ${plural(count, 'jogo zerado', 'jogos zerados')}`,
      };
    });
  });

  readonly statuses = computed<StatsSliceItem[]>(() => {
    const totals = this.stats()?.totals;
    if (!totals) return [];
    return [
      { key: 'completed', label: 'Zerados', value: totals.completed, tone: 'success' },
      { key: 'playing', label: 'Jogando', value: totals.playing, tone: 'primary' },
      { key: 'backlog', label: 'Na fila', value: totals.backlog, tone: 'neutral' },
      { key: 'dropped', label: 'Dropados', value: totals.dropped, tone: 'danger' },
    ];
  });

  readonly genres = computed<StatsBarItem[]>(() =>
    (this.stats()?.topGenres ?? []).map((genre) => ({
      key: genre.id,
      label: genre.name,
      value: genre.count,
    })),
  );

  readonly platforms = computed<StatsSliceItem[]>(() =>
    (this.stats()?.topPlatforms ?? []).map((platform) => ({
      key: platform.key,
      label: platform.name,
      value: platform.count,
    })),
  );

  readonly completionTypes = computed<StatsBarItem[]>(() =>
    (this.stats()?.completionTypes ?? []).map((item) => ({
      key: item.type,
      label: item.type,
      value: item.count,
    })),
  );

  readonly ratingColumns = computed<StatsColumnItem[]>(() =>
    (this.stats()?.ratings.distribution ?? []).map((bucket) => ({
      key: String(bucket.value),
      label: ratingLabel(bucket.value),
      value: bucket.count,
      description: `Nota ${formatRating(bucket.value)}: ${plural(bucket.count, 'avaliação', 'avaliações')}`,
    })),
  );

  /** Invalida respostas antigas ao trocar de perfil (inclusive A → B → A). */
  private generation = 0;
  private loadedKey: string | null = null;
  private fingerprint: string | null = null;

  constructor(layoutStore: ProfileLayoutStore) {
    layoutStore.sidebarComponent.set(null);

    effect(() => {
      const profile = this.profileStore.current();
      if (!profile?.$id || !profile.fingerprint) return;
      const key = JSON.stringify([profile.$id, profile.fingerprint]);
      const fingerprint = profile.fingerprint;
      untracked(() => {
        if (key === this.loadedKey) return;
        void this.load(fingerprint, key);
      });
    });
  }

  retry() {
    if (this.fingerprint) void this.load(this.fingerprint, this.loadedKey);
  }

  private load(fingerprint: string, key: string | null) {
    const generation = ++this.generation;
    this.loadedKey = key;
    this.fingerprint = fingerprint;
    this.stats.set(null);
    this.loading.set(true);
    this.error.set(false);

    return this.runAsSsrTask(async () => {
      try {
        const stats = await this.service.stats(fingerprint);
        if (generation === this.generation) this.stats.set(stats);
      } catch {
        if (generation === this.generation) this.error.set(true);
      } finally {
        if (generation === this.generation) this.loading.set(false);
      }
    });
  }
}
