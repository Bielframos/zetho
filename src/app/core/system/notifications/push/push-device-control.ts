import { Component, inject } from '@angular/core';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSectionHeader } from '../../../../shared/ui/section-header';
import { NotificationStore } from '../notification.store';
import { PushDeviceStore } from './push-device.store';

/** "Push neste aparelho": ativar ou desativar o envio para este navegador. */
@Component({
  selector: 'app-push-device-control',
  standalone: true,
  imports: [UiLoading, UiSectionHeader],
  template: `
    @if (device.supported()) {
      <div class="border-t border-gray-6" aria-live="polite">
        <ui-section-header
          title="Push neste aparelho"
          [description]="description()"
        >
        @if (device.state() === 'on') {
          <button
            type="button"
            class="ui-secondary-btn max-md:w-full"
            [disabled]="device.busy()"
            (click)="disable()"
          >
            @if (device.busy()) {
              <ui-loading [inline]="true" size="sm" />
            }
            Desativar neste aparelho
          </button>
        } @else if (device.state() === 'off') {
          <button
            type="button"
            class="ui-primary-btn max-md:w-full"
            [disabled]="device.busy()"
            (click)="enable()"
          >
            @if (device.busy()) {
              <ui-loading [inline]="true" size="sm" />
            }
            Ativar neste aparelho
          </button>
        }
        </ui-section-header>
      </div>
    }
  `,
})
export class PushDeviceControl {
  protected readonly device = inject(PushDeviceStore);
  private readonly toasts = inject(NotificationStore);

  protected description() {
    switch (this.device.state()) {
      case 'on':
        return 'Este aparelho recebe os avisos mesmo com o Zetho fechado.';
      case 'denied':
        return 'As notificações estão bloqueadas neste navegador. Libere nas configurações do site para ativar.';
      default:
        return 'Receba os avisos mesmo com o Zetho fechado. Cada aparelho é ativado separadamente.';
    }
  }

  constructor() {
    this.device.init();
  }

  async enable() {
    try {
      await this.device.enable();
      if (this.device.state() === 'on')
        this.toasts.show({ type: 'success', message: 'Push ativado neste aparelho.' });
    } catch {
      this.toasts.show({
        type: 'error',
        message: 'Não foi possível ativar o push agora. Tente de novo.',
      });
    }
  }

  async disable() {
    try {
      await this.device.disable();
      this.toasts.show({ type: 'info', message: 'Push desativado neste aparelho.' });
    } catch {
      this.toasts.show({
        type: 'error',
        message: 'Não foi possível desativar o push agora. Tente de novo.',
      });
    }
  }
}
