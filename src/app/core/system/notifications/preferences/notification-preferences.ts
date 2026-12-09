import {
  afterRenderEffect,
  Component,
  effect,
  ElementRef,
  inject,
  untracked,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthStore } from '../../../auth/auth.store';
import { UiSkeleton } from '../../../../shared/ui/skeleton';
import { PushDeviceControl } from '../push/push-device-control';
import { PushDeviceStore } from '../push/push-device.store';
import { NotificationStore } from '../notification.store';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationPreferencesStore,
} from './notification-preferences.store';

const CATEGORIES: {
  key: NotificationCategory;
  title: string;
  description: string;
}[] = [
  {
    key: 'social',
    title: 'Social',
    description:
      'Seguidores, curtidas, votos nas reviews e respostas.',
  },
  {
    key: 'sessions',
    title: 'Jogatinas',
    description:
      'Confirmações, mudanças e lembretes. Convites sempre aparecem no app.',
  },
  {
    key: 'releases',
    title: 'Lançamentos',
    description:
      'Lançamento de jogos da lista de desejos ou com hype.',
  },
  {
    key: 'news',
    title: 'Notícias',
    description: 'Novidades dos jogos em que você ativou o sino.',
  },
];

const CHANNEL_LABEL: Record<NotificationChannel, string> = {
  inApp: 'No app',
  email: 'E-mail',
  push: 'Push',
};

/** Seção "Notificações" de Minha conta: categoria × canal. */
@Component({
  selector: 'app-notification-preferences',
  standalone: true,
  imports: [UiSkeleton, PushDeviceControl],
  template: `
    @if (store.status() !== 'unavailable') {
      <h2 class="sr-only">Notificações</h2>

      <section aria-live="polite">
        @switch (store.status()) {
          @case ('error') {
            <div
              class="m-4 flex flex-col gap-3 border border-danger-line bg-danger-bg p-3 text-sm text-danger md:flex-row md:items-center md:justify-between"
              role="alert"
            >
              <p class="flex items-center gap-2">
                <i class="ph ph-warning-circle text-base" aria-hidden="true"></i>
                Não foi possível carregar suas preferências.
              </p>
              <button type="button" class="ui-secondary-btn shrink-0" (click)="store.load()">
                Tentar novamente
              </button>
            </div>
          }
          @case ('ready') {
            <div
              class="hidden border-b border-gray-6 px-4 py-2 text-xs text-gray-10 md:grid md:grid-cols-[minmax(0,1fr)_repeat(var(--channels),4.5rem)] md:gap-x-4"
              [style.--channels]="columns().length"
              aria-hidden="true"
            >
              <span></span>
              @for (column of columns(); track column) {
                <span class="text-center">{{ channelLabel[column] }}</span>
              }
            </div>
            <ul class="flex flex-col divide-y divide-gray-6">
              @for (category of categories; track category.key) {
                <li
                  role="group"
                  [attr.aria-labelledby]="'notif-pref-' + category.key"
                  class="flex flex-col gap-1 px-4 py-3 md:grid md:grid-cols-[minmax(0,1fr)_repeat(var(--channels),4.5rem)] md:items-center md:gap-x-4"
                  [style.--channels]="columns().length"
                >
                  <div class="min-w-0 md:pr-4">
                    <h3
                      [id]="'notif-pref-' + category.key"
                      class="text-sm font-medium text-gray-12"
                    >
                      {{ category.title }}
                    </h3>
                    <p class="mt-0.5 text-sm text-gray-11">{{ category.description }}</p>
                  </div>
                  @for (channel of columns(); track channel) {
                    @if (hasChannel(category.key, channel)) {
                      <div class="md:flex md:justify-center">
                        <label
                          class="group flex min-h-11 cursor-pointer select-none items-center justify-between gap-3 text-sm text-gray-12 md:min-h-0 md:justify-center has-disabled:cursor-default has-disabled:text-gray-10"
                          [attr.title]="hint(category.key, channel)"
                        >
                          <span class="md:sr-only">{{ channelLabel[channel] }}</span>
                          <input
                            type="checkbox"
                            role="switch"
                            class="sr-only"
                            [checked]="checked(category.key, channel)"
                            [disabled]="disabled(category.key, channel)"
                            [attr.aria-describedby]="
                              hint(category.key, channel) ? 'notif-pref-push-hint' : null
                            "
                            (change)="toggle(category.key, channel, $event)"
                          />
                          <span
                            class="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors group-has-checked:bg-blue-9 group-has-focus-visible:ring-2 group-has-focus-visible:ring-focus-ring group-has-focus-visible:ring-offset-2 group-has-focus-visible:ring-offset-gray-1 group-has-disabled:opacity-50"
                            aria-hidden="true"
                          >
                            <span
                              class="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform group-has-checked:translate-x-4"
                            ></span>
                            @if (store.isSaving(category.key, channel)) {
                              <i
                                class="ph ph-spinner absolute -left-6 top-1/2 -translate-y-1/2 animate-spin text-sm text-gray-11"
                              ></i>
                            }
                          </span>
                        </label>
                        @if (hint(category.key, channel); as reason) {
                          <p class="pb-2 text-xs text-gray-10 md:hidden">{{ reason }}</p>
                        }
                      </div>
                    } @else {
                      <span class="hidden text-center text-gray-9 md:block" aria-hidden="true">–</span>
                    }
                  }
                </li>
              }
            </ul>
            <p id="notif-pref-push-hint" class="border-t border-gray-6 px-4 py-3 text-xs text-gray-10">
              E-mails de conta (verificação, senha) sempre são enviados.
              @if (showPush()) {
                Push depende de "No app" estar ligado.
              }
            </p>
            @if (showPush()) {
              <app-push-device-control />
            }
          }
          @default {
            <div role="status" aria-label="Carregando preferências…">
              @for (row of skeletonRows; track row) {
                <div class="flex flex-col gap-2 border-b border-gray-6 px-4 py-3">
                  <ui-skeleton [height]="16" [width]="22" />
                  <ui-skeleton [height]="12" [width]="60" />
                </div>
              }
            </div>
          }
        }
      </section>
    }
  `,
})
export class NotificationPreferencesSection {
  protected readonly store = inject(NotificationPreferencesStore);
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(NotificationStore);
  private readonly device = inject(PushDeviceStore);
  protected readonly categories = CATEGORIES;
  protected readonly channelLabel = CHANNEL_LABEL;
  protected readonly skeletonRows = [0, 1, 2, 3];

  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly host = inject(ElementRef<HTMLElement>);
  private scrolledToFragment = false;

  constructor() {
    effect(() => {
      const userId = this.auth.user()?.$id;
      untracked(() => {
        this.store.reset();
        if (userId) void this.store.load();
      });
    });
    // Atalho do painel de notificações: /minha-conta#notificacoes.
    afterRenderEffect(() => {
      if (this.store.status() !== 'ready' || this.scrolledToFragment) return;
      if (this.route?.snapshot.fragment !== 'notificacoes') return;
      this.scrolledToFragment = true;
      (this.host.nativeElement as HTMLElement).scrollIntoView?.({
        block: 'start',
      });
    });
  }

  /** Push só aparece quando a instância e o app têm chaves configuradas. */
  showPush() {
    return this.store.pushAvailable() && this.device.canUsePush();
  }

  /** Colunas da matriz: só os canais disponíveis hoje. */
  columns(): NotificationChannel[] {
    return this.showPush() ? ['inApp', 'email', 'push'] : ['inApp', 'email'];
  }

  hasChannel(category: NotificationCategory, channel: NotificationChannel) {
    return this.channels(category).includes(channel);
  }

  channels(category: NotificationCategory): NotificationChannel[] {
    const available = this.store.view()?.channels[category] ?? [];
    return available.filter((channel) => channel !== 'push' || this.showPush());
  }

  checked(category: NotificationCategory, channel: NotificationChannel) {
    return this.store.value(category, channel);
  }

  disabled(category: NotificationCategory, channel: NotificationChannel) {
    return (
      this.store.isSaving(category, channel) ||
      (channel === 'push' && !this.store.value(category, 'inApp'))
    );
  }

  hint(category: NotificationCategory, channel: NotificationChannel) {
    return channel === 'push' && !this.store.value(category, 'inApp')
      ? 'Ligue "No app" para receber push desta categoria.'
      : null;
  }

  async toggle(
    category: NotificationCategory,
    channel: NotificationChannel,
    event: Event,
  ) {
    const enabled = (event.target as HTMLInputElement).checked;
    try {
      await this.store.set(category, channel, enabled);
    } catch {
      (event.target as HTMLInputElement).checked = !enabled;
      this.toasts.show({
        type: 'error',
        message: 'Não foi possível salvar essa preferência. Tente de novo.',
      });
    }
  }
}
