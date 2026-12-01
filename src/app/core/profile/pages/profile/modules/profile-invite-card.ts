import { afterNextRender, Component, inject, signal } from '@angular/core';
import { AuthStore } from '../../../../auth/auth.store';
import { NotificationStore } from '../../../../system/notifications/notification.store';
import { UiLoading } from '../../../../../shared/ui/loading';
import { environment } from '../../../../../../environments/environment';
import { ZCoinsService } from '../../../../zCoins/zcoins.service';

@Component({
  selector: 'app-profile-invite-card',
  standalone: true,
  imports: [UiLoading],
  template: `
    <section class="p-4">
      @if (authStore.profile()?.inviteCode; as code) {
        <div
          class="flex items-center gap-2 border border-gray-6 rounded-lg px-3 py-2"
        >
          <span class="font-mono text-gray-12 flex-1 truncate text-sm tracking-wide">{{
            inviteLink(code)
          }}</span>
          <button
            (click)="copyInviteLink(code)"
            class="ui-ghost-btn shrink-0"
            data-size="icon"
            [attr.title]="inviteCopied() ? 'Copiado' : 'Copiar link'"
          >
            <i
              [class]="
                'ph text-[16px] ' +
                (inviteCopied() ? 'ph-check text-success' : 'ph-copy')
              "
            ></i>
          </button>
        </div>
        <p class="text-xs text-gray-10 mt-2">
          Quem entrar pelo link já começa conectado a você.
        </p>
        <p
          class="mt-2 flex items-center gap-1.5 text-xs text-gray-11"
          data-testid="invite-reward"
        >
          <img src="/z-coin.webp" class="h-4 w-4" alt="" />
          @if (inviteReward(); as amount) {
            <span>
              <strong class="font-semibold text-gray-12">+{{ amount }} Z-Coins</strong>
              por amigo que criar conta.
            </span>
          } @else {
            <span>Você ganha Z-Coins por amigo que criar conta.</span>
          }
        </p>
      } @else {
        <p class="text-sm text-gray-11 mt-4 mb-3">
          Você ainda não tem link de convite.
        </p>
        <button
          (click)="generateCode()"
          [disabled]="generatingCode()"
          class="ui-secondary-btn w-full disabled:opacity-50"
        >
          @if (generatingCode()) {
            <ui-loading [inline]="true" size="sm"></ui-loading>
            Gerando…
          } @else {
            <i class="ph ph-magic-wand text-[16px]"></i>
            Gerar link de convite
          }
        </button>
      }
    </section>
  `,
})
export class AppProfileInviteCard {
  authStore = inject(AuthStore);
  private notification = inject(NotificationStore);

  private zcoins = inject(ZCoinsService);

  generatingCode = signal(false);
  inviteCopied = signal(false);
  /** Valor pago por amigo, vindo das mesmas regras que pagam o convite. */
  inviteReward = signal<number | null>(null);

  constructor() {
    afterNextRender(() => {
      this.zcoins
        .getEarningRules()
        .then((rules) => {
          const amount = rules.find((rule) => rule.reason === 'friend_joined')
            ?.amount;
          if (typeof amount === 'number' && amount > 0)
            this.inviteReward.set(amount);
        })
        .catch(() => undefined);
    });
  }

  inviteLink(code: string) {
    return new URL(
      `registrar?invite=${encodeURIComponent(code)}`,
      environment.appUrl,
    ).toString();
  }

  async copyInviteLink(code: string) {
    try {
      await navigator.clipboard.writeText(this.inviteLink(code));
      this.inviteCopied.set(true);
      setTimeout(() => this.inviteCopied.set(false), 2000);
    } catch {
      this.notification.show({
        message: 'Não foi possível copiar o link.',
        type: 'error',
      });
    }
  }

  async generateCode() {
    this.generatingCode.set(true);
    try {
      await this.authStore.generateInviteCode();
    } catch {
      this.notification.show({
        message: 'Não foi possível gerar o link.',
        type: 'error',
      });
    } finally {
      this.generatingCode.set(false);
    }
  }
}
