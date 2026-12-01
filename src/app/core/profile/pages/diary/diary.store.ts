import { isPlatformBrowser } from '@angular/common';
import {
  computed,
  effect,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import type { DiaryRow } from '../../../zEntries/zEntries.types';

export type DiaryGroup = { key: string; label: string; rows: DiaryRow[] };

const monthFormat = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function diaryMonthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return 'Sem data';
  const label = monthFormat.format(new Date(`${key}-01T00:00:00.000Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Estado da aba Diário de um perfil. Fornecido pela página (uma instância por
 * visita). Respostas de outro perfil ou sessão são descartadas (A → B → A).
 */
@Injectable()
export class ProfileDiaryStore {
  private readonly zEntries = inject(ZEntryService);
  private readonly profiles = inject(ProfileStore);
  private readonly auth = inject(AuthStore);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly pageSize = 30;

  readonly rows = signal<DiaryRow[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly error = signal(false);
  /** Anotações pessoais: só carregadas e exibidas para o dono do perfil. */
  readonly notes = signal<Record<string, string>>({});
  readonly notesError = signal(false);
  readonly hasMore = computed(() => this.rows().length < this.total());
  readonly isOwner = computed(() => {
    const profile = this.profiles.current();
    const viewer = this.auth.profile();
    return (
      !!profile?.fingerprint &&
      !!viewer?.fingerprint &&
      profile.fingerprint === viewer.fingerprint
    );
  });
  readonly groups = computed<DiaryGroup[]>(() => {
    const groups = new Map<string, DiaryRow[]>();
    for (const row of this.rows()) {
      if (!groups.has(row.monthKey)) groups.set(row.monthKey, []);
      groups.get(row.monthKey)!.push(row);
    }
    return [...groups].map(([key, rows]) => ({
      key,
      label: diaryMonthLabel(key),
      rows,
    }));
  });

  private generation = 0;
  private key: string | null = null;

  constructor() {
    effect(() => {
      const profile = this.profiles.current();
      const viewer = this.auth.profile()?.fingerprint ?? null;
      const key = profile
        ? JSON.stringify([profile.$id, profile.fingerprint, viewer])
        : null;
      untracked(() => {
        if (key === this.key) return;
        this.key = key;
        this.reset();
        if (profile) void this.loadMore();
      });
    });
  }

  async loadMore() {
    const profile = this.profiles.current();
    if (!profile?.fingerprint || this.loading()) return;
    if (this.loaded() && !this.hasMore() && !this.error()) return;
    const generation = this.generation;
    const offset = this.rows().length;
    this.loading.set(true);
    this.error.set(false);
    try {
      const page = await this.zEntries.getDiary(profile.fingerprint, {
        pageSize: this.pageSize,
        offset,
      });
      if (generation !== this.generation) return;
      this.rows.update((rows) => {
        const known = new Set(rows.map((row) => row.$id));
        return [...rows, ...page.rows.filter((row) => !known.has(row.$id))];
      });
      // Sem novas linhas, para de paginar mesmo se o total divergir.
      this.total.set(page.rows.length ? page.total : this.rows().length);
      this.loaded.set(true);
      if (this.isOwner())
        void this.loadNotes(
          generation,
          profile.fingerprint,
          page.rows.map((row) => row.gameId),
        );
    } catch {
      if (generation === this.generation) this.error.set(true);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  private async loadNotes(
    generation: number,
    owner: string,
    gameIds: string[],
  ) {
    if (!this.browser || !gameIds.length) return;
    try {
      const notes = await this.zEntries.getOwnNotes(gameIds);
      // Confere de novo: a sessão ou o perfil podem ter mudado no caminho.
      if (
        generation !== this.generation ||
        this.auth.profile()?.fingerprint !== owner ||
        this.profiles.current()?.fingerprint !== owner
      )
        return;
      this.notes.update((current) => ({ ...current, ...notes }));
    } catch {
      if (generation === this.generation) this.notesError.set(true);
    }
  }

  private reset() {
    this.generation++;
    this.rows.set([]);
    this.total.set(0);
    this.loaded.set(false);
    this.error.set(false);
    this.loading.set(false);
    this.notes.set({});
    this.notesError.set(false);
  }
}
