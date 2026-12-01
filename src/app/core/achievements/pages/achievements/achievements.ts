import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs/operators';
import { ProfileLayoutStore } from '../../../../shared/app/profile-layout/profile-layout.store';
import { UiLoading } from '../../../../shared/ui/loading';
import { createSsrTaskRunner } from '../../../../utils/ssr-task';
import { AuthStore } from '../../../auth/auth.store';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { AchievementsService, BadgeShowcaseStore } from '../../achievements.service';
import { BadgeCatalogItem, SHOWCASE_LIMIT } from '../../achievements.types';
import { UiBadgeIcon } from '../../components/badge-icon';

@Component({
  selector: 'app-profile-achievements',
  standalone: true,
  imports: [UiBadgeIcon, UiLoading],
  templateUrl: './achievements.html',
})
export class ProfileAchievementsPage {
  private readonly service = inject(AchievementsService);
  private readonly showcaseStore = inject(BadgeShowcaseStore);
  private readonly profileStore = inject(ProfileStore);
  private readonly authStore = inject(AuthStore);
  private readonly notification = inject(NotificationStore);
  private readonly route = inject(ActivatedRoute);
  private readonly runAsSsrTask = createSsrTaskRunner();

  readonly limit = SHOWCASE_LIMIT;
  readonly catalog = signal<BadgeCatalogItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly saving = signal(false);
  /** Ids na vitrine, na ordem escolhida. */
  readonly showcase = signal<string[]>([]);

  readonly highlighted = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('insignia'))),
    { initialValue: null },
  );

  readonly itsMe = computed(
    () =>
      !!this.profileStore.current() &&
      this.authStore.profile()?.$id === this.profileStore.current()?.$id,
  );
  readonly gamertag = computed(
    () => this.profileStore.current()?.gamertag ?? 'Este jogador',
  );
  readonly unlockedCount = computed(
    () => this.catalog().filter((badge) => badge.unlockedAt).length,
  );
  readonly sorted = computed(() =>
    [...this.catalog()].sort(
      (a, b) => Number(!!b.unlockedAt) - Number(!!a.unlockedAt),
    ),
  );

  /** Invalida respostas antigas ao trocar perfil ou sessão (inclusive A → B → A). */
  private generation = 0;
  private loadedKey: string | null = null;
  private profileId: string | null = null;

  constructor(layoutStore: ProfileLayoutStore) {
    layoutStore.sidebarComponent.set(null);

    effect(() => {
      const profileId = this.profileStore.current()?.$id ?? null;
      const viewer = this.authStore.user()?.$id ?? null;
      if (!profileId) return;
      const key = JSON.stringify([profileId, viewer]);
      untracked(() => {
        if (key === this.loadedKey) return;
        void this.load(profileId, key);
      });
    });
  }

  retry() {
    if (this.profileId) void this.load(this.profileId, this.loadedKey);
  }

  progressPercent(badge: BadgeCatalogItem) {
    if (badge.unlockedAt || badge.threshold <= 0) return 100;
    return Math.min(100, Math.round((badge.progress / badge.threshold) * 100));
  }

  isShowcased(badge: BadgeCatalogItem) {
    return this.showcase().includes(badge.id);
  }

  canAdd() {
    return this.showcase().length < SHOWCASE_LIMIT;
  }

  formatDate(iso: string | null) {
    if (!iso) return '';
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        });
  }

  async toggleShowcase(badge: BadgeCatalogItem) {
    const profileId = this.profileId;
    if (!profileId || !this.itsMe() || !badge.unlockedAt || this.saving()) {
      return;
    }
    const previous = this.showcase();
    const next = previous.includes(badge.id)
      ? previous.filter((id) => id !== badge.id)
      : [...previous, badge.id];
    if (next.length > SHOWCASE_LIMIT) {
      this.notification.show({
        message: `A vitrine comporta até ${SHOWCASE_LIMIT} insígnias. Tire uma para incluir outra.`,
        type: 'info',
      });
      return;
    }

    const generation = this.generation;
    this.showcase.set(next);
    this.saving.set(true);
    try {
      const items = await this.showcaseStore.save(profileId, next);
      if (generation !== this.generation) return;
      this.showcase.set(items.map((item) => item.id));
      this.notification.show({
        message: previous.includes(badge.id)
          ? `"${badge.name}" saiu da vitrine.`
          : `"${badge.name}" está na sua vitrine.`,
        type: 'success',
      });
    } catch {
      if (generation !== this.generation) return;
      this.showcase.set(previous);
      this.notification.show({
        message: 'Não foi possível atualizar a vitrine. Tente de novo.',
        type: 'error',
      });
    } finally {
      if (generation === this.generation) this.saving.set(false);
    }
  }

  private load(profileId: string, key: string | null) {
    const generation = ++this.generation;
    this.loadedKey = key;
    this.profileId = profileId;
    this.catalog.set([]);
    this.showcase.set([]);
    this.error.set(false);
    this.saving.set(false);
    this.loading.set(true);

    return this.runAsSsrTask(async () => {
      try {
        const [catalog, showcase] = await Promise.all([
          this.service.getCatalog(profileId),
          this.service.getShowcase(profileId),
        ]);
        if (generation !== this.generation) return;
        this.catalog.set(Array.isArray(catalog) ? catalog : []);
        this.showcase.set(showcase.map((item) => item.id));
        this.showcaseStore.set(profileId, showcase);
      } catch {
        if (generation === this.generation) this.error.set(true);
      } finally {
        if (generation === this.generation) this.loading.set(false);
      }
    });
  }
}
