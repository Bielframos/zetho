import { Component, computed, inject, input, signal } from '@angular/core';
import { AuthStore } from '../../../core/auth/auth.store';
import { ReportTargetType } from '../../../core/safety/safety.types';
import { ReportDialog } from './report-dialog';

/**
 * Botão "Denunciar" para itens públicos. Some para visitantes e para o
 * próprio autor quando o dono é conhecido; a API valida de novo.
 */
@Component({
  selector: 'app-report-action',
  imports: [ReportDialog],
  host: { class: 'contents' },
  template: `
    @if (visible()) {
      <button
        type="button"
        [class]="buttonClass()"
        [class.ui-action-btn]="variant() === 'action'"
        [class.ui-ghost-btn]="variant() === 'ghost'"
        [attr.data-size]="showLabel() ? null : 'icon'"
        [attr.aria-label]="'Denunciar ' + subject()"
        [title]="'Denunciar ' + subject()"
        (click)="open.set(true)"
      >
        <i class="ph ph-flag text-[16px]" aria-hidden="true"></i>
        @if (showLabel()) {
          <span>Denunciar</span>
        }
      </button>
      <app-report-dialog
        [(open)]="open"
        [targetType]="targetType()"
        [targetId]="targetId()"
        [subject]="subject()"
      />
    }
  `,
})
export class ReportAction {
  private readonly auth = inject(AuthStore);

  readonly targetType = input.required<ReportTargetType>();
  readonly targetId = input.required<string>();
  /** Perfil do autor, quando a tela já sabe; esconde a ação no próprio item. */
  readonly ownerProfileId = input<string | null | undefined>(undefined);
  readonly subject = input('este conteúdo');
  readonly showLabel = input(false);
  readonly variant = input<'action' | 'ghost'>('action');
  /** Classes extras para alinhar ao tamanho dos botões vizinhos. */
  readonly buttonClass = input('');

  protected readonly open = signal(false);
  protected readonly visible = computed(() => {
    const me = this.auth.profile()?.$id;
    const owner = this.ownerProfileId();
    return this.auth.isAuthenticated() && !!this.targetId() && (!owner || owner !== me);
  });
}
