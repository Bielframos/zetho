import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSectionHeader } from '../../../../shared/ui/section-header';
import { ConnectedApp, ConnectedAppsService } from '../../../connected-apps/connected-apps.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { AuthStore } from '../../auth.store';

/** Aplicativos com acesso à conta, em Minha conta, com a opção de desconectar. */
@Component({
  selector: 'app-connected-apps',
  imports: [DatePipe, UiLoading, UiSectionHeader],
  template: `
    <ui-section-header
      headingId="privacy-apps"
      title="Aplicativos conectados"
      description="Assistentes que você autorizou a usar sua conta."
    />

    <section aria-labelledby="privacy-apps" aria-live="polite">
      @switch (status()) {
        @case ('loading') {
          <ui-loading variant="subtle" fallback="Carregando…" />
        }
        @case ('error') {
          <div class="flex flex-col items-start gap-2 px-4 pb-4">
            <p class="text-sm text-danger" role="alert">Não foi possível carregar a lista.</p>
            <button type="button" class="ui-secondary-btn" (click)="load()">Tentar novamente</button>
          </div>
        }
        @default {
          @if (items().length === 0) {
            <p class="px-4 pb-4 text-sm text-gray-11">Nenhum aplicativo conectado.</p>
          } @else {
            <ul class="flex flex-col divide-y divide-gray-6">
              @for (app of items(); track app.id) {
                <li class="flex items-center gap-3 px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <span class="block truncate text-gray-12">{{ app.client }}</span>
                    <span class="block text-xs text-gray-10">Conectado em {{ app.connectedAt | date: 'dd/MM/yyyy' }}</span>
                    <ul class="mt-1 text-xs text-gray-11">
                      @for (scope of app.scopes; track scope.id) {
                        <li>{{ scope.label }}</li>
                      }
                    </ul>
                  </div>
                  <button
                    type="button"
                    class="ui-secondary-btn shrink-0"
                    data-size="sm"
                    [disabled]="removing() !== null"
                    [attr.aria-label]="'Desconectar ' + app.client"
                    (click)="disconnect(app)"
                  >
                    @if (removing() === app.id) {
                      <ui-loading [inline]="true" size="sm" />
                    }
                    Desconectar
                  </button>
                </li>
              }
            </ul>
          }
        }
      }
    </section>
  `,
})
export class ConnectedApps {
  private readonly apps = inject(ConnectedAppsService);
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(NotificationStore);

  protected readonly items = signal<ConnectedApp[]>([]);
  protected readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly removing = signal<string | null>(null);
  private request = 0;

  constructor() {
    effect(() => {
      // Trocar de conta descarta a lista e a resposta que ainda viria.
      const user = this.auth.user();
      untracked(() => {
        this.request++;
        this.items.set([]);
        if (user) void this.load();
      });
    });
  }

  protected async load() {
    const request = ++this.request;
    this.status.set('loading');
    try {
      const { items } = await this.apps.list();
      if (request !== this.request) return;
      this.items.set(items);
      this.status.set('ready');
    } catch {
      if (request === this.request) this.status.set('error');
    }
  }

  protected async disconnect(app: ConnectedApp) {
    if (this.removing()) return;
    this.removing.set(app.id);
    try {
      await this.apps.disconnect(app.id);
      this.items.update((items) => items.filter((item) => item.id !== app.id));
      this.toasts.show({ type: 'success', message: `${app.client} desconectado.` });
    } catch {
      this.toasts.show({ type: 'error', message: 'Não foi possível desconectar. Tente de novo.' });
    } finally {
      this.removing.set(null);
    }
  }
}
