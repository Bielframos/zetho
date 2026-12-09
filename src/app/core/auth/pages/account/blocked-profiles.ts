import { DatePipe } from '@angular/common';
import { Component, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { appwrite } from '../../../../shared/infra/appwrite/appwrite.client';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSectionHeader } from '../../../../shared/ui/section-header';
import { AuthStore } from '../../auth.store';
import { BlocksStore } from '../../../safety/blocks.store';
import { BlockedProfile } from '../../../safety/safety.types';
import { NotificationStore } from '../../../system/notifications/notification.store';

/** Lista de perfis bloqueados em Minha conta, com a opção de desbloquear. */
@Component({
  selector: 'app-blocked-profiles',
  imports: [DatePipe, RouterLink, UiLoading, UiSectionHeader],
  template: `
    <ui-section-header
      headingId="privacy-blocked"
      title="Perfis bloqueados"
      description="Não podem seguir, responder nem convidar você."
    />

    <section aria-labelledby="privacy-blocked" aria-live="polite">
      @switch (blocks.status()) {
        @case ('loading') {
          <ui-loading variant="subtle" fallback="Carregando…" />
        }
        @case ('error') {
          <div class="flex flex-col items-start gap-2 px-4 pb-4">
            <p class="text-sm text-danger" role="alert">Não foi possível carregar a lista.</p>
            <button type="button" class="ui-secondary-btn" (click)="blocks.load()">Tentar novamente</button>
          </div>
        }
        @default {
          @if (blocks.items().length === 0) {
            <p class="px-4 pb-4 text-sm text-gray-11">Ninguém bloqueado.</p>
          } @else {
            <ul class="flex flex-col divide-y divide-gray-6">
              @for (person of blocks.items(); track person.profileId) {
                <li class="flex items-center gap-3 px-4 py-3">
                  <img [src]="avatar(person)" alt="" class="h-8 w-8 shrink-0 rounded-full object-cover" />
                  <div class="min-w-0 flex-1">
                    <a
                      [routerLink]="['/player', person.gamertag]"
                      class="block truncate text-gray-12 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >&#64;{{ person.gamertag }}</a>
                    <span class="text-xs text-gray-10">Bloqueado em {{ person.blockedAt | date: 'dd/MM/yyyy' }}</span>
                  </div>
                  <button
                    type="button"
                    class="ui-secondary-btn shrink-0"
                    data-size="sm"
                    [disabled]="blocks.isPending(person.profileId)"
                    [attr.aria-label]="'Desbloquear @' + person.gamertag"
                    (click)="unblock(person)"
                  >
                    @if (blocks.isPending(person.profileId)) {
                      <ui-loading [inline]="true" size="sm" />
                    }
                    Desbloquear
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
export class BlockedProfiles {
  protected readonly blocks = inject(BlocksStore);
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(NotificationStore);

  constructor() {
    effect(() => {
      if (this.auth.user()) untracked(() => void this.blocks.ensureLoaded());
    });
  }

  protected async unblock(person: BlockedProfile) {
    try {
      await this.blocks.unblock(person.profileId);
      this.toasts.show({ type: 'success', message: `@${person.gamertag} desbloqueado.` });
    } catch {
      this.toasts.show({ type: 'error', message: 'Não foi possível desbloquear. Tente de novo.' });
    }
  }

  protected avatar(person: BlockedProfile) {
    return (
      person.avatarUrl ||
      appwrite.avatars.getInitials({ name: person.gamertag, width: 64, height: 64, background: '3e63dd' })
    );
  }
}
