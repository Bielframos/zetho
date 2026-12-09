import { NgClass } from '@angular/common';
import {
  Component,
  ElementRef,
  input,
  output,
  viewChildren,
} from '@angular/core';
import { UiStatusIcon } from './status-icon';
import { EntryLogPlayedStatus } from '../entry-log/entry-log.types';

export type PickerStatus = EntryLogPlayedStatus | 'backlog';

interface PickerAction {
  key: PickerStatus;
  label: string;
}

/** Os quatro status em linha: única fonte de ícones, rótulos e estados. */
export const PICKER_ACTIONS: readonly PickerAction[] = [
  { key: 'completed', label: 'Zerei' },
  { key: 'backlog', label: 'Biblioteca' },
  { key: 'playing', label: 'Jogando' },
  { key: 'dropped', label: 'Dropei' },
];

const ACTIVE_CLASSES: Record<PickerStatus, string> = {
  completed: 'bg-blue-9 text-white enabled:hover:bg-blue-10',
  backlog: 'bg-success-bg text-success',
  playing: 'bg-info-bg text-info',
  dropped: 'bg-danger-bg text-danger',
};

const INACTIVE_CLASSES: Record<PickerStatus, string> = {
  completed: 'text-gray-11 enabled:hover:bg-blue-9 enabled:hover:text-white',
  backlog: 'text-gray-11 enabled:hover:text-success enabled:hover:bg-success-bg',
  playing: 'text-gray-11 enabled:hover:text-info enabled:hover:bg-info-bg',
  dropped: 'text-gray-11 enabled:hover:text-danger enabled:hover:bg-danger-bg',
};

@Component({
  selector: 'ui-status-picker',
  standalone: true,
  imports: [NgClass, UiStatusIcon],
  template: `
    <div
      role="group"
      [attr.aria-label]="label()"
      class="grid w-full auto-rows-auto grid-cols-4 divide-x divide-gray-6 animate-fade-in-slide md:h-full"
    >
      @for (action of actions; track action.key) {
        <button
          #button
          type="button"
          (click)="picked.emit(action.key)"
          [disabled]="busy() || !released()"
          [attr.aria-pressed]="status() === action.key"
          class="flex w-full cursor-pointer flex-col items-center justify-center gap-2 px-2 py-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-md"
          [ngClass]="
            status() === action.key
              ? activeClasses[action.key]
              : inactiveClasses[action.key]
          "
        >
          <ui-status-icon [status]="action.key" />
          {{ action.label }}
        </button>
      }
    </div>
  `,
  host: { class: 'block w-full' },
})
export class UiStatusPicker {
  /** Status atual do jogo (marcado), se houver. */
  readonly status = input<string | null | undefined>(null);
  /** Desabilita tudo enquanto salva ou em intervalo entre toques. */
  readonly busy = input(false);
  /** Antes do lançamento nenhum dos quatro fica disponível. */
  readonly released = input(true);
  readonly label = input('Status do jogo');
  readonly picked = output<PickerStatus>();

  readonly actions = PICKER_ACTIONS;
  readonly activeClasses = ACTIVE_CLASSES;
  readonly inactiveClasses = INACTIVE_CLASSES;
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('button');

  focusFirst() {
    const buttons = this.buttons().map((ref) => ref.nativeElement);
    (buttons.find((button) => !button.disabled) ?? buttons[0])?.focus({
      preventScroll: true,
    });
  }
}
