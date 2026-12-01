import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import { ZCoinsService } from './zcoins.service';
import { ZCoinStatementItem } from './zcoins.types';

const PAGE_SIZE = 20;

/**
 * Estado do extrato de Z-Coins. Cada carga ganha uma geração: respostas de uma
 * sessão anterior (inclusive na troca A → B → A) são descartadas.
 */
@Injectable()
export class ZCoinStatementStore {
  private readonly zcoins = inject(ZCoinsService);
  private readonly auth = inject(AuthStore);

  readonly items = signal<ZCoinStatementItem[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly loadMoreError = signal<string | null>(null);
  private readonly cursor = signal<string | null>(null);
  readonly hasMore = computed(() => this.cursor() !== null);

  private generation = 0;
  private loadedFor: string | null = null;

  /** Carrega a primeira página para a pessoa logada (ou recarrega). */
  async load(force = false) {
    const userId = this.auth.profile()?.userId ?? null;
    if (!userId) {
      this.reset();
      return;
    }
    if (!force && this.loadedFor === userId && !this.error()) return;

    const generation = ++this.generation;
    this.loadedFor = userId;
    this.items.set([]);
    this.cursor.set(null);
    this.error.set(null);
    this.loadMoreError.set(null);
    this.loadingMore.set(false);
    this.loading.set(true);

    try {
      const page = await this.zcoins.getStatement({ limit: PAGE_SIZE });
      if (generation !== this.generation) return;
      this.items.set(page.items ?? []);
      this.cursor.set(page.nextCursor ?? null);
    } catch {
      if (generation === this.generation) {
        this.error.set('Não foi possível carregar o extrato.');
      }
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async loadMore() {
    const cursor = this.cursor();
    if (!cursor || this.loading() || this.loadingMore()) return;

    const generation = this.generation;
    this.loadingMore.set(true);
    this.loadMoreError.set(null);

    try {
      const page = await this.zcoins.getStatement({
        limit: PAGE_SIZE,
        cursor,
      });
      if (generation !== this.generation) return;
      const seen = new Set(this.items().map((item) => item.id));
      this.items.update((list) => [
        ...list,
        ...(page.items ?? []).filter((item) => !seen.has(item.id)),
      ]);
      this.cursor.set(page.nextCursor ?? null);
    } catch {
      if (generation === this.generation) {
        this.loadMoreError.set('Não foi possível carregar mais lançamentos.');
      }
    } finally {
      if (generation === this.generation) this.loadingMore.set(false);
    }
  }

  reset() {
    this.generation += 1;
    this.loadedFor = null;
    this.items.set([]);
    this.cursor.set(null);
    this.error.set(null);
    this.loadMoreError.set(null);
    this.loading.set(false);
    this.loadingMore.set(false);
  }
}
