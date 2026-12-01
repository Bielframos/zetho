import { computed, inject, Injectable, signal } from '@angular/core';
import { SocialApi } from '../../../../shared/infra/social-api';

export type NotificationCategory = 'social' | 'sessions' | 'releases' | 'news';
export type NotificationChannel = 'inApp' | 'email' | 'push';

export type NotificationPreferences = Record<
  NotificationCategory,
  Partial<Record<NotificationChannel, boolean>>
>;

export type NotificationPreferencesView = {
  preferences: NotificationPreferences;
  channels: Record<NotificationCategory, NotificationChannel[]>;
  pushAvailable: boolean;
};

export type PreferencesStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';

const PATH = 'api/notifications/preferences';

/**
 * Preferências de notificação da sessão atual. Cada alteração é salva na
 * hora (parcial) e desfeita na tela se a API recusar. Respostas de outra
 * sessão são descartadas.
 */
@Injectable({ providedIn: 'root' })
export class NotificationPreferencesStore {
  private readonly api = inject(SocialApi);
  private generation = 0;
  private readonly viewSignal = signal<NotificationPreferencesView | null>(null);
  private readonly statusSignal = signal<PreferencesStatus>('idle');
  private readonly saving = signal<ReadonlySet<string>>(new Set());

  readonly view = this.viewSignal.asReadonly();
  readonly status = this.statusSignal.asReadonly();
  readonly pushAvailable = computed(() => !!this.viewSignal()?.pushAvailable);

  isSaving(category: NotificationCategory, channel: NotificationChannel) {
    return this.saving().has(`${category}.${channel}`);
  }

  value(category: NotificationCategory, channel: NotificationChannel) {
    return this.viewSignal()?.preferences[category]?.[channel] !== false;
  }

  /** Troca de sessão: esquece o que foi carregado. */
  reset() {
    this.generation += 1;
    this.viewSignal.set(null);
    this.statusSignal.set('idle');
    this.saving.set(new Set());
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.statusSignal.set('loading');
    try {
      const view = await this.api.request<NotificationPreferencesView>(
        PATH,
        'GET',
        undefined,
        () => generation === this.generation,
      );
      if (generation !== this.generation) return;
      this.viewSignal.set(view);
      this.statusSignal.set('ready');
    } catch (error) {
      if (generation !== this.generation) return;
      // API sem a novidade: a seção some em vez de mostrar erro.
      this.statusSignal.set(
        (error as { status?: number })?.status === 404 ? 'unavailable' : 'error',
      );
    }
  }

  async set(
    category: NotificationCategory,
    channel: NotificationChannel,
    enabled: boolean,
  ): Promise<void> {
    const current = this.viewSignal();
    if (!current) return;
    const generation = this.generation;
    const key = `${category}.${channel}`;
    const previous = current.preferences[category]?.[channel];
    this.patchLocal(category, channel, enabled);
    this.saving.update((set) => new Set(set).add(key));
    try {
      const view = await this.api.request<NotificationPreferencesView>(
        PATH,
        'PATCH',
        { [category]: { [channel]: enabled } },
        () => generation === this.generation,
      );
      if (generation !== this.generation) return;
      // Mantém outras alterações ainda em voo; o servidor confirma esta.
      this.patchLocal(category, channel, view.preferences[category]?.[channel] !== false);
    } catch (error) {
      if (generation === this.generation)
        this.patchLocal(category, channel, previous !== false);
      throw error;
    } finally {
      if (generation === this.generation)
        this.saving.update((set) => {
          const next = new Set(set);
          next.delete(key);
          return next;
        });
    }
  }

  private patchLocal(
    category: NotificationCategory,
    channel: NotificationChannel,
    enabled: boolean,
  ) {
    this.viewSignal.update((view) =>
      view
        ? {
            ...view,
            preferences: {
              ...view.preferences,
              [category]: { ...view.preferences[category], [channel]: enabled },
            },
          }
        : view,
    );
  }
}
