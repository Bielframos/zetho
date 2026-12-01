import { computed, inject, Injectable, signal } from '@angular/core';
import { SocialApi } from '../../shared/infra/social-api';
import {
  BADGE_FALLBACK_NAMES,
  BadgeCatalogItem,
  BadgeShowcaseItem,
  BadgeShowcaseResponse,
} from './achievements.types';

@Injectable({ providedIn: 'root' })
export class AchievementsService {
  private readonly api = inject(SocialApi);

  getCatalog(profileId: string) {
    return this.api.requestPublic<BadgeCatalogItem[]>(
      `achievements/${encodeURIComponent(profileId)}/badges/catalog`,
    );
  }

  async getShowcase(profileId: string): Promise<BadgeShowcaseItem[]> {
    const response = await this.api.requestPublic<BadgeShowcaseResponse>(
      `achievements/${encodeURIComponent(profileId)}/showcase`,
    );
    return toItems(response);
  }

  async setShowcase(
    profileId: string,
    badges: string[],
  ): Promise<BadgeShowcaseItem[]> {
    const response = await this.api.request<BadgeShowcaseResponse>(
      `achievements/${encodeURIComponent(profileId)}/showcase`,
      'PUT',
      { badges },
    );
    return toItems(response);
  }
}

function toItems(response: BadgeShowcaseResponse | null | undefined) {
  if (Array.isArray(response?.items)) return response.items;
  return (response?.badges ?? []).map((id) => ({
    id,
    name: BADGE_FALLBACK_NAMES[id] ?? 'Insígnia',
    description: '',
    unlockedAt: null,
    number: null,
  }));
}

/**
 * Vitrine por perfil, compartilhada entre o cartão do perfil e a página de
 * conquistas. Uma gravação invalida cargas em andamento do mesmo perfil.
 */
@Injectable({ providedIn: 'root' })
export class BadgeShowcaseStore {
  private readonly service = inject(AchievementsService);
  private readonly entries = signal<ReadonlyMap<string, BadgeShowcaseItem[]>>(
    new Map(),
  );
  private readonly versions = new Map<string, number>();
  private readonly pending = new Map<string, Promise<void>>();

  readonly snapshot = computed(() => this.entries());

  items(profileId: string | null | undefined) {
    return profileId ? this.entries().get(profileId) : undefined;
  }

  load(profileId: string, force = false): Promise<void> {
    if (!force && this.entries().has(profileId)) return Promise.resolve();
    const inFlight = this.pending.get(profileId);
    if (inFlight && !force) return inFlight;

    const version = this.versions.get(profileId) ?? 0;
    const request = this.service
      .getShowcase(profileId)
      .then((items) => {
        if ((this.versions.get(profileId) ?? 0) !== version) return;
        this.write(profileId, items);
      })
      .catch(() => {
        /* Sem vitrine na tela; a próxima visita tenta de novo. */
      })
      .finally(() => {
        if (this.pending.get(profileId) === request)
          this.pending.delete(profileId);
      });
    this.pending.set(profileId, request);
    return request;
  }

  /** Grava a vitrine do dono e publica o resultado para todas as telas. */
  async save(profileId: string, badges: string[]) {
    const items = await this.service.setShowcase(profileId, badges);
    this.set(profileId, items);
    return items;
  }

  set(profileId: string, items: BadgeShowcaseItem[]) {
    this.versions.set(profileId, (this.versions.get(profileId) ?? 0) + 1);
    this.write(profileId, items);
  }

  private write(profileId: string, items: BadgeShowcaseItem[]) {
    this.entries.update((current) => {
      const next = new Map(current);
      next.set(profileId, items);
      return next;
    });
  }
}
