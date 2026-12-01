import { Component, input } from '@angular/core';

/**
 * Cabeçalho de seção de painéis de configuração (Minha conta): título `h2`
 * discreto, descrição opcional e uma ação projetada à direita.
 */
@Component({
  selector: 'ui-section-header',
  standalone: true,
  template: `
    <div
      class="flex flex-col gap-3 px-4 pt-4 pb-3 md:flex-row md:items-center md:justify-between"
    >
      <div class="min-w-0">
        <h2
          [id]="headingId() || null"
          class="text-base font-medium"
          [class.text-gray-12]="tone() === 'default'"
          [class.text-danger]="tone() === 'danger'"
        >
          {{ title() }}
        </h2>
        @if (description()) {
          <p class="mt-0.5 text-sm text-gray-11">{{ description() }}</p>
        }
      </div>
      <div class="shrink-0 empty:hidden"><ng-content /></div>
    </div>
  `,
})
export class UiSectionHeader {
  title = input.required<string>();
  description = input<string>('');
  tone = input<'default' | 'danger'>('default');
  /** `id` do título, para a seção apontar com `aria-labelledby`. */
  headingId = input<string>('');
}
