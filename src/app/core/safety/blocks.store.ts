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
import { AuthStore } from '../auth/auth.store';
import { ConnectionsService } from '../connections/connections.service';
import { SafetyService } from './safety.service';
import { BlockedProfile } from './safety.types';

/**
 * Perfis que a sessão atual bloqueou. A API aplica o bloqueio; este estado
 * serve à interface (menus, lista em Minha conta) e ao filtro das leituras
 * que o app ainda faz direto nas tabelas, como os comentários do jogo.
 * Só guarda o que a própria pessoa bloqueou: nunca quem a bloqueou.
 */
@Injectable({ providedIn: 'root' })
export class BlocksStore {
  private readonly auth = inject(AuthStore);
  private readonly safety = inject(SafetyService);
  private readonly connections = inject(ConnectionsService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly itemsSignal = signal<BlockedProfile[]>([]);
  private readonly pendingSignal = signal<ReadonlySet<string>>(new Set());
  readonly items = this.itemsSignal.asReadonly();
  readonly pending = this.pendingSignal.asReadonly();
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly blockedIds = computed(
    () => new Set(this.itemsSignal().map((item) => item.profileId)),
  );

  private session: unknown = undefined;
  private loading: Promise<void> | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => this.syncSession(user));
    });
  }

  private syncSession(user = this.auth.user()) {
    if (this.session === user) return;
    this.session = user;
    this.loading = null;
    this.itemsSignal.set([]);
    this.pendingSignal.set(new Set());
    this.status.set('idle');
  }

  private guard() {
    this.syncSession();
    const session = this.auth.user();
    return () => this.auth.user() === session;
  }

  isBlocked(profileId: string | null | undefined) {
    return !!profileId && this.blockedIds().has(profileId);
  }

  isPending(profileId: string) {
    return this.pendingSignal().has(profileId);
  }

  /** Carrega uma vez por sessão; chamadas simultâneas compartilham a leitura. */
  ensureLoaded(): Promise<void> {
    this.syncSession();
    if (!this.browser || !this.auth.isAuthenticated()) return Promise.resolve();
    if (this.status() === 'ready') return Promise.resolve();
    return this.loading ?? this.load();
  }

  load(): Promise<void> {
    const current = this.guard();
    if (!this.browser || !this.auth.isAuthenticated()) return Promise.resolve();
    this.status.set('loading');
    const request = this.safety
      .listBlocks(current)
      .then(({ items }) => {
        if (!current()) return;
        this.itemsSignal.set(items);
        this.status.set('ready');
      })
      .catch(() => {
        if (current()) this.status.set('error');
      })
      .finally(() => {
        if (current() && this.loading === request) this.loading = null;
      });
    this.loading = request;
    return request;
  }

  async block(profile: { $id: string; gamertag: string; avatarUrl?: string | null }) {
    const current = this.guard();
    if (this.isPending(profile.$id)) return;
    this.setPending(profile.$id, true);
    try {
      await this.safety.block(profile.$id, current);
      if (!current()) return;
      if (!this.isBlocked(profile.$id))
        this.itemsSignal.update((items) => [
          {
            profileId: profile.$id,
            gamertag: profile.gamertag,
            avatarUrl: profile.avatarUrl ?? null,
            blockedAt: new Date().toISOString(),
          },
          ...items,
        ]);
      // O seguir foi desfeito nos dois sentidos: listas de conexões recarregam.
      this.connections.revision.update((value) => value + 1);
    } finally {
      if (current()) this.setPending(profile.$id, false);
    }
  }

  async unblock(profileId: string) {
    const current = this.guard();
    if (this.isPending(profileId)) return;
    this.setPending(profileId, true);
    try {
      await this.safety.unblock(profileId, current);
      if (!current()) return;
      this.itemsSignal.update((items) =>
        items.filter((item) => item.profileId !== profileId),
      );
    } finally {
      if (current()) this.setPending(profileId, false);
    }
  }

  /** Remove itens de autores bloqueados de uma leitura feita direto na tabela. */
  async withoutBlocked<T>(
    items: T[],
    authorOf: (item: T) => string | null | undefined,
  ): Promise<T[]> {
    await this.ensureLoaded();
    const blocked = this.blockedIds();
    return blocked.size
      ? items.filter((item) => !blocked.has(authorOf(item) ?? ''))
      : items;
  }

  private setPending(profileId: string, value: boolean) {
    this.pendingSignal.update((pending) => {
      const next = new Set(pending);
      if (value) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  }
}
