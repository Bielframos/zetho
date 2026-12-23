import { inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { ID } from 'appwrite';
import { isPlatformBrowser } from '@angular/common';
import { AuthStore } from '../auth/auth.store';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { safeLocalStorage } from '../../utils/platform-storage';
import { GameWithEntry } from '../../types';

export const SHELF_STATUSES = ['completed', 'playing', 'wishlist'] as const;
export type ShelfStatus = (typeof SHELF_STATUSES)[number];

export interface OnboardingDraft {
  step: number;
  status: ShelfStatus;
  games: GameWithEntry[];
}

type Progress = {
  revision: string;
  completedRun: string | null;
  previousRun?: string | null;
  draft: OnboardingDraft | null;
};

const preferenceKey = 'zethoOnboarding';

function readJson(key: string): unknown {
  try {
    return JSON.parse(safeLocalStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function readDraft(value: unknown): OnboardingDraft | null {
  const draft = value as Partial<OnboardingDraft> | null;
  if (!draft?.step || ![1, 2, 3, 4].includes(draft.step) || !Array.isArray(draft.games))
    return null;

  return {
    step: draft.step,
    status: draft.status && SHELF_STATUSES.includes(draft.status) ? draft.status : 'completed',
    games: draft.games
      .filter((game) => typeof game?.$id === 'string' && typeof game?.name === 'string')
      .map(({ $id, name, coverUrl, slug, releaseDate, releaseYear }) =>
        ({ $id, name, coverUrl, slug, releaseDate, releaseYear }) as GameWithEntry),
  };
}

function readProgress(value: unknown): Progress | null {
  const raw = value as Partial<Progress> | null;
  if (typeof raw?.revision !== 'string' ||
      (raw.completedRun !== null && typeof raw.completedRun !== 'string')) return null;
  const draft = readDraft(raw.draft);
  return raw.draft === null || draft
    ? {
        revision: raw.revision,
        completedRun: raw.completedRun,
        previousRun: typeof raw.previousRun === 'string' ? raw.previousRun : null,
        draft,
      }
    : null;
}

@Injectable({ providedIn: 'root' })
export class OnboardingProgressStore {
  private readonly auth = inject(AuthStore);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cache = signal(new Map<string, Progress>());
  private queue = Promise.resolve();
  private readonly synced = new Map<string, string>();

  private legacyKey(owner: string) {
    return `zetho:onboarding:v2:${owner}`;
  }

  private cacheKey(owner: string) {
    return `zetho:onboarding:v3:${owner}`;
  }

  private cached(owner: string) {
    return this.cache().get(owner) ?? readProgress(readJson(this.cacheKey(owner)));
  }

  draft(owner: string): OnboardingDraft | null {
    if (!this.browser || !owner) return null;
    const local = this.cached(owner);
    return local ? local.draft : readDraft(readJson(this.legacyKey(owner)));
  }

  private cacheProgress(owner: string, progress: Progress) {
    this.cache.update((cache) => new Map(cache).set(owner, progress));
    safeLocalStorage.setItem(this.cacheKey(owner), JSON.stringify(progress));
    safeLocalStorage.removeItem(this.legacyKey(owner));
  }

  save(owner: string, draft: OnboardingDraft | null, completedRun: string | null) {
    if (!this.browser || !owner || this.auth.profile()?.fingerprint !== owner) return;
    // A page may outlive its run while another device completes it.
    const local = this.cached(owner);
    if (local && local.completedRun !== completedRun) return;

    if (!this.auth.user()) {
      if (draft) safeLocalStorage.setItem(this.legacyKey(owner), JSON.stringify(readDraft(draft)));
      else safeLocalStorage.removeItem(this.legacyKey(owner));
      return;
    }

    const revision = ID.unique();
    this.cacheProgress(owner, {
      revision,
      completedRun: draft ? completedRun : revision,
      previousRun: draft ? undefined : completedRun,
      draft: readDraft(draft),
    });
    return this.refresh(owner);
  }

  completedRun(owner: string) {
    return this.browser ? this.cached(owner)?.completedRun ?? null : null;
  }

  refresh(owner: string): Promise<void> {
    const user = this.auth.user();
    if (!this.browser || !owner || !user || this.auth.profile()?.fingerprint !== owner)
      return Promise.resolve();

    const session = this.auth.sessionVersion();
    const current = () => this.auth.sessionVersion() === session &&
      this.auth.user()?.$id === user.$id && this.auth.profile()?.fingerprint === owner;

    const syncedKey = `${this.cacheKey(owner)}:synced`;
    const markSynced = (revision: string) => {
      this.synced.set(owner, revision);
      safeLocalStorage.setItem(syncedKey, revision);
    };

    const reconcile = async () => {
      if (!current()) return;
      // Read the account immediately before the write to verify the owner and
      // carry forward its other preferences.
      const account = await appwrite.account.get<Record<string, unknown>>().catch(() => null);
      if (!current()) return;
      if (!account) {
        const initial = readProgress((user.prefs as Record<string, unknown> | undefined)?.[preferenceKey]);
        if (initial && !this.cached(owner)) {
          this.cacheProgress(owner, initial);
          markSynced(initial.revision);
        }
        return;
      }
      if (account.$id !== user.$id) return;
      const remote = readProgress(account.prefs[preferenceKey]);
      const local = this.cached(owner);
      const legacy = local ? null : this.draft(owner);

      // A fresh server revision supersedes a previously synchronized cache.
      // A local edit may retry only against the remote revision it started from.
      const synced = this.synced.get(owner) ?? safeLocalStorage.getItem(syncedKey);
      const completesCurrentRun = local && !local.draft && remote?.draft &&
        remote.completedRun === local.previousRun;
      if (remote && !completesCurrentRun && (
        local?.revision === remote.revision ||
        remote.revision !== synced ||
        (local?.draft && local.completedRun !== remote.completedRun)
      )) {
        this.cacheProgress(owner, remote);
        markSynced(remote.revision);
        return;
      }

      const next = local ?? (legacy ? {
        revision: ID.unique(),
        completedRun: null,
        draft: legacy,
      } : null);

      if (!next) return;
      if (!local) this.cacheProgress(owner, next);
      const prefs = { ...account.prefs, [preferenceKey]: next };
      if (new TextEncoder().encode(JSON.stringify(prefs)).length > 65_536) return;
      await appwrite.account.updatePrefs({ prefs });
      if (current()) markSynced(next.revision);
    };

    // Coalesce queued writes through the current cache, with at most one
    // preference read/modify/write sequence in flight in this browser tab.
    this.queue = this.queue.then(reconcile).catch(() => {
      // Keep the draft for a retry on the next visit, focus or save.
    });
    return this.queue;
  }
}
