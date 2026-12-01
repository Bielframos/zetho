import { isPlatformBrowser } from '@angular/common';
import {
  computed,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import { safeLocalStorage } from '../../utils/platform-storage';
import { normalize } from './search.helpers';

export const RECENT_SEARCHES_LIMIT = 8;
/** Abaixo disso a busca nem dispara; não faz sentido guardar. */
export const RECENT_SEARCH_MIN_LENGTH = 3;
const RECENT_SEARCH_MAX_LENGTH = 80;
const STORAGE_PREFIX = 'zetho:recent-searches:';

/**
 * Buscas recentes guardadas só neste dispositivo (localStorage), separadas por
 * conta: quem entra depois no mesmo aparelho não vê o histórico de outra
 * pessoa. No servidor (SSR) a lista é sempre vazia e nada é lido nem gravado.
 */
@Injectable({ providedIn: 'root' })
export class RecentSearchesStore {
  private readonly auth = inject(AuthStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Força a releitura do storage depois de cada escrita. */
  private readonly version = signal(0);

  private readonly storageKey = computed(
    () => STORAGE_PREFIX + (this.auth.user()?.$id ?? 'visitante'),
  );

  readonly items = computed<string[]>(() => {
    this.version();
    const key = this.storageKey();
    return this.isBrowser ? this.read(key) : [];
  });

  record(query: string) {
    const term = clean(query);
    if (!this.isBrowser || term.length < RECENT_SEARCH_MIN_LENGTH) return;
    const key = normalize(term);
    const next = [
      term,
      ...this.items().filter((item) => normalize(item) !== key),
    ].slice(0, RECENT_SEARCHES_LIMIT);
    this.write(next);
  }

  remove(query: string) {
    if (!this.isBrowser) return;
    const key = normalize(query);
    this.write(this.items().filter((item) => normalize(item) !== key));
  }

  clear() {
    if (!this.isBrowser) return;
    safeLocalStorage.removeItem(this.storageKey());
    this.version.update((value) => value + 1);
  }

  private read(key: string): string[] {
    const raw = safeLocalStorage.getItem(key);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const seen = new Set<string>();
      return parsed
        .filter((item): item is string => typeof item === 'string')
        .map(clean)
        .filter((item) => {
          const normalized = normalize(item);
          if (item.length < RECENT_SEARCH_MIN_LENGTH || seen.has(normalized))
            return false;
          seen.add(normalized);
          return true;
        })
        .slice(0, RECENT_SEARCHES_LIMIT);
    } catch {
      return [];
    }
  }

  private write(items: string[]) {
    if (items.length === 0) safeLocalStorage.removeItem(this.storageKey());
    else safeLocalStorage.setItem(this.storageKey(), JSON.stringify(items));
    this.version.update((value) => value + 1);
  }
}

function clean(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, RECENT_SEARCH_MAX_LENGTH);
}
