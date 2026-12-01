import { Component, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiModal } from '../../ui/modal/modal';
import { NotificationStore } from '../../../core/system/notifications/notification.store';
import { SafetyService } from '../../../core/safety/safety.service';
import { readApiError } from '../../../core/safety/api-error';
import { REPORT_REASONS, ReportReason, ReportTargetType } from '../../../core/safety/safety.types';

let nextId = 0;

/** Formulário de denúncia: motivo obrigatório e observação opcional. */
@Component({
  selector: 'app-report-dialog',
  imports: [UiModal, FormsModule],
  // Esc fecha só o diálogo, não o painel que o contém (ex.: comentários).
  host: { '(keydown.escape)': '$event.stopPropagation()' },
  template: `
    @if (open()) {
      <ui-modal
        [isOpen]="true"
        (isOpenChange)="onOpenChange($event)"
        [title]="'Denunciar ' + subject()"
        description="Quem você denunciar não fica sabendo quem enviou. A equipe analisa cada caso."
        actionLabel="Enviar denúncia"
        [showCloseButton]="true"
        [loading]="submitting()"
        (submit)="send($event)"
      >
        <form class="flex flex-col gap-4 py-4" (submit)="$event.preventDefault()">
          <fieldset class="flex flex-col gap-2" [attr.aria-describedby]="error() ? errorId : null">
            <legend class="mb-2 text-sm text-gray-12">Qual é o problema?</legend>
            <div class="flex flex-col divide-y divide-gray-6 overflow-hidden rounded-lg border border-gray-6">
              @for (option of reasons; track option.value) {
                <label
                  class="flex cursor-pointer items-start gap-3 px-3 py-3 transition-colors hover:bg-gray-3 has-[:checked]:bg-blue-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-focus-ring"
                >
                  <input
                    type="radio"
                    class="mt-1 accent-blue-9 outline-none"
                    [name]="'report-reason-' + uid"
                    [value]="option.value"
                    [ngModel]="reason()"
                    (ngModelChange)="pick($event)"
                  />
                  <span class="flex min-w-0 flex-col">
                    <span class="text-sm text-gray-12">{{ option.label }}</span>
                    <span class="text-xs text-gray-11">{{ option.hint }}</span>
                  </span>
                </label>
              }
            </div>
          </fieldset>

          <label class="flex flex-col gap-1 text-sm" [for]="'report-note-' + uid">
            <span class="text-gray-12">Observação <span class="text-gray-11">(opcional)</span></span>
          </label>
          <textarea
            [id]="'report-note-' + uid"
            [name]="'report-note-' + uid"
            maxlength="500"
            rows="3"
            class="-mt-3 max-h-40 min-h-20 w-full rounded-lg border border-line-strong bg-transparent px-3 py-2 text-sm text-gray-12 outline-none placeholder:text-gray-10 focus:ring-2 focus:ring-focus-ring"
            placeholder="Conte o que aconteceu, se ajudar a entender."
            [ngModel]="note()"
            (ngModelChange)="note.set($event)"
          ></textarea>
          <span class="-mt-3 self-end text-xs text-gray-10">{{ note().length }}/500</span>

          @if (error()) {
            <p
              [id]="errorId"
              role="alert"
              class="rounded-lg border border-danger-line bg-danger-bg px-3 py-2 text-sm text-danger"
            >
              {{ error() }}
            </p>
          }
        </form>
      </ui-modal>
    }
  `,
})
export class ReportDialog {
  private readonly safety = inject(SafetyService);
  private readonly toasts = inject(NotificationStore);

  readonly open = model(false);
  readonly targetType = input.required<ReportTargetType>();
  readonly targetId = input.required<string>();
  /** Complemento do título, ex.: "esta review" ou "o perfil de @ana". */
  readonly subject = input('este conteúdo');

  protected readonly reasons = REPORT_REASONS;
  protected readonly uid = ++nextId;
  protected readonly errorId = `report-error-${this.uid}`;
  protected readonly reason = signal<ReportReason | null>(null);
  protected readonly note = signal('');
  protected readonly submitting = signal(false);
  protected readonly error = signal('');

  protected pick(value: ReportReason) {
    this.reason.set(value);
    this.error.set('');
  }

  protected onOpenChange(value: boolean | null) {
    if (value) return;
    this.open.set(false);
    this.reset();
  }

  protected async send({ close }: { close: () => void }) {
    const reason = this.reason();
    if (this.submitting()) return;
    if (!reason) {
      this.error.set('Escolha um motivo para enviar.');
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    try {
      const result = await this.safety.report({
        targetType: this.targetType(),
        targetId: this.targetId(),
        reason,
        note: this.note(),
      });
      this.toasts.show(
        result.status === 'already_reported'
          ? { type: 'info', message: 'Você já tinha denunciado este conteúdo. A equipe vai analisar.' }
          : { type: 'success', message: 'Denúncia enviada. Obrigado por avisar.' },
      );
      close();
    } catch (error) {
      const { status, message } = readApiError(error);
      this.error.set(
        status === 429
          ? 'Você enviou muitas denúncias nas últimas 24 horas. Tente de novo mais tarde.'
          : status === 404
            ? 'Este conteúdo não está mais disponível.'
            : status === 400 && message
              ? message
              : 'Não foi possível enviar a denúncia. Tente de novo.',
      );
    } finally {
      this.submitting.set(false);
    }
  }

  private reset() {
    this.reason.set(null);
    this.note.set('');
    this.error.set('');
    this.submitting.set(false);
  }
}
