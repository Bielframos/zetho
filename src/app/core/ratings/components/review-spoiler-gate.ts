import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';

/**
 * Esconde título e texto de uma review marcada com spoiler até a pessoa pedir.
 *
 * O conteúdo fica fora do componente e só deve ser renderizado com
 * `@if (gate.open())` — assim o texto oculto não entra no DOM, no HTML do SSR
 * nem em prévias. Sem spoiler, `open()` é sempre verdadeiro e nada aparece.
 *
 * ```html
 * <ui-review-spoiler-gate #gate="spoilerGate" [active]="review.containsSpoilers" [controls]="'review-' + review.$id" />
 * @if (gate.open()) { <div [id]="'review-' + review.$id">…</div> }
 * ```
 */
@Component({
  selector: 'ui-review-spoiler-gate',
  standalone: true,
  exportAs: 'spoilerGate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Sem caixa própria: não abre espaço em pilhas com `gap` quando não há spoiler.
  host: { class: 'contents' },
  template: `
    @if (active()) {
      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-2 border border-gray-6 bg-gray-2 px-3 py-2 text-sm text-gray-11"
      >
        <span class="flex min-w-0 items-center gap-2">
          <i class="ph ph-eye-slash text-gray-11" aria-hidden="true"></i>
          @if (revealed()) {
            Esta review contém spoilers.
          } @else {
            Esta review contém spoilers. O texto está oculto.
          }
        </span>
        <button
          type="button"
          class="ui-action-btn ml-auto focus:ring-2 focus:ring-focus-ring"
          [attr.aria-expanded]="revealed()"
          [attr.aria-controls]="controls()"
          (click)="toggle()"
        >
          <i
            class="ph"
            [class.ph-eye]="!revealed()"
            [class.ph-eye-closed]="revealed()"
            aria-hidden="true"
          ></i>
          {{ revealed() ? 'Ocultar' : 'Mostrar review' }}
        </button>
      </div>
    }
  `,
})
export class ReviewSpoilerGate {
  readonly active = input(false, {
    transform: (value: boolean | null | undefined) => value === true,
  });
  /** Id do elemento revelado, para `aria-controls`. */
  readonly controls = input<string | null>(null);

  readonly revealed = signal(false);
  readonly open = computed(() => !this.active() || this.revealed());

  toggle(): void {
    this.revealed.update((value) => !value);
  }
}
