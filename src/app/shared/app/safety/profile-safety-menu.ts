import { Menu, MenuContent, MenuItem, MenuTrigger } from '@angular/aria/menu';
import { OverlayModule } from '@angular/cdk/overlay';
import { Component, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { AuthStore } from '../../../core/auth/auth.store';
import { BlocksStore } from '../../../core/safety/blocks.store';
import { NotificationStore } from '../../../core/system/notifications/notification.store';
import { UiModal } from '../../ui/modal/modal';
import { ReportDialog } from './report-dialog';

type MenuProfile = { $id: string; gamertag: string; avatarUrl?: string | null };

/**
 * Ações de segurança no perfil de outra pessoa: denunciar e bloquear.
 * Bloquear pede confirmação e explica o efeito; o bloqueado não é avisado.
 */
@Component({
  selector: 'app-profile-safety-menu',
  imports: [Menu, MenuContent, MenuItem, MenuTrigger, OverlayModule, UiModal, ReportDialog],
  host: { class: 'contents' },
  template: `
    @if (visible() && profile(); as person) {
      <button
        ngMenuTrigger
        #origin
        #trigger="ngMenuTrigger"
        [menu]="safetyMenu()"
        type="button"
        class="profile-theme-action ui-action-btn border-none! shrink-0"
        data-size="icon"
        [attr.aria-label]="'Mais ações para @' + person.gamertag"
        [title]="'Mais ações para @' + person.gamertag"
      >
        <i class="ph ph-dots-three text-[16px]" aria-hidden="true"></i>
      </button>

      <ng-template
        [cdkConnectedOverlayOpen]="trigger.expanded()"
        [cdkConnectedOverlay]="{ origin, usePopover: 'inline' }"
        [cdkConnectedOverlayPositions]="[
          { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
        ]"
        cdkAttachPopoverAsChild
      >
        <div ngMenu #safetyMenu="ngMenu">
          <ng-template ngMenuContent>
            <div ngMenuItem value="Denunciar perfil" (click)="reportOpen.set(true)">
              <i class="ph ph-flag" aria-hidden="true"></i>
              <span>Denunciar perfil</span>
            </div>
            @if (blocked()) {
              <div ngMenuItem value="Desbloquear" (click)="unblock(person)">
                <i class="ph ph-prohibit-inset" aria-hidden="true"></i>
                <span>Desbloquear &#64;{{ person.gamertag }}</span>
              </div>
            } @else {
              <div ngMenuItem value="Bloquear" (click)="confirmOpen.set(true)">
                <i class="ph ph-prohibit text-danger" aria-hidden="true"></i>
                <span>Bloquear &#64;{{ person.gamertag }}</span>
              </div>
            }
          </ng-template>
        </div>
      </ng-template>

      <app-report-dialog
        [(open)]="reportOpen"
        targetType="profile"
        [targetId]="person.$id"
        [subject]="'o perfil de @' + person.gamertag"
      />

      @if (confirmOpen()) {
        <ui-modal
          [isOpen]="true"
          (isOpenChange)="$event || confirmOpen.set(false)"
          [title]="'Bloquear @' + person.gamertag + '?'"
          actionLabel="Bloquear"
          [destructive]="true"
          [loading]="pending()"
          (submit)="block(person, $event)"
        >
          <ul class="flex list-disc flex-col gap-2 py-4 pl-5 text-sm text-gray-11">
            <li>Vocês deixam de se seguir, e &#64;{{ person.gamertag }} não poderá seguir você de novo.</li>
            <li>&#64;{{ person.gamertag }} não poderá responder ao que você publica nem convidar você para Jogatinas.</li>
            <li>Você deixa de ver publicações, reviews e comentários dessa pessoa no feed, no fórum e nas notificações.</li>
            <li>&#64;{{ person.gamertag }} não recebe aviso. Dá para desbloquear quando quiser em Minha conta.</li>
          </ul>
        </ui-modal>
      }
    }
  `,
})
export class ProfileSafetyMenu {
  private readonly auth = inject(AuthStore);
  private readonly blocks = inject(BlocksStore);
  private readonly toasts = inject(NotificationStore);

  readonly profile = input<MenuProfile | null | undefined>(null);
  protected readonly safetyMenu = viewChild<Menu<string>>('safetyMenu');
  protected readonly reportOpen = signal(false);
  protected readonly confirmOpen = signal(false);

  protected readonly visible = computed(() => {
    const target = this.profile()?.$id;
    return this.auth.isAuthenticated() && !!target && target !== this.auth.profile()?.$id;
  });
  protected readonly blocked = computed(() => this.blocks.isBlocked(this.profile()?.$id));
  protected readonly pending = computed(() => {
    const target = this.profile()?.$id;
    return !!target && this.blocks.isPending(target);
  });

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => void this.blocks.ensureLoaded());
    });
  }

  protected async block(person: MenuProfile, { close }: { close: () => void }) {
    try {
      await this.blocks.block(person);
      close();
      this.toasts.show({ type: 'success', message: `Você bloqueou @${person.gamertag}.` });
    } catch {
      this.toasts.show({ type: 'error', message: 'Não foi possível bloquear agora. Tente de novo.' });
    }
  }

  protected async unblock(person: MenuProfile) {
    try {
      await this.blocks.unblock(person.$id);
      this.toasts.show({ type: 'success', message: `Você desbloqueou @${person.gamertag}.` });
    } catch {
      this.toasts.show({ type: 'error', message: 'Não foi possível desbloquear agora. Tente de novo.' });
    }
  }
}
