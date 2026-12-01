import { NgClass } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  inject,
  Component,
  forwardRef,
  Input,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';

@Component({
  selector: 'ui-input',
  standalone: true,
  imports: [FormsModule, NgClass],
  templateUrl: './input.html',
  host: { class: 'block min-w-0' },
  styles: [
    `
      input.hide-number-controls {
        appearance: textfield;
        -moz-appearance: textfield;
      }
      input.hide-number-controls::-webkit-inner-spin-button,
      input.hide-number-controls::-webkit-outer-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }
    `,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UiInput),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiInput implements ControlValueAccessor {
  private readonly changeDetector = inject(ChangeDetectorRef);
  // Input
  @Input() label = '';
  @Input() type: 'text' | 'email' | 'password' | 'number' = 'text';
  @Input() name = '';
  @Input() id = '';
  @Input() placeholder = '';
  @Input() autocomplete = '';
  @Input() describedBy: string | null = null;
  @Input({ transform: booleanAttribute }) invalid = false;
  @Input({ transform: booleanAttribute }) required = false;
  @Input({ transform: booleanAttribute }) disabled = false;
  @Input() icon = '';
  @Input() min: number | string | null = null;
  @Input() max: number | string | null = null;
  @Input() step: number | string | null = null;
  @Input({ transform: booleanAttribute }) hideNumberControls = false;
  @Input() variant: 'primary' | 'secondary' = 'primary';
  /** Em campos de senha, mostra um botão para exibir ou ocultar o texto. */
  @Input({ transform: booleanAttribute }) revealable = false;

  // Valor interno do input
  value = '';
  revealed = false;

  get canReveal() {
    return this.revealable && this.type === 'password';
  }

  get inputType() {
    return this.canReveal && this.revealed ? 'text' : this.type;
  }

  toggleReveal() {
    this.revealed = !this.revealed;
    this.changeDetector.markForCheck();
  }

  // Métodos padrão do ControlValueAccessor
  onChange = (value: any) => {};
  onTouched = () => {};

  // Método chamado pelo Angular para atualizar o valor no template
  writeValue(value: any): void {
    this.value = value == null ? '' : String(value);
    this.changeDetector.markForCheck();
  }

  // Registra o callback de mudança
  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  // Registra o callback de “toque”
  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  // Quando o input muda
  handleChange(event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.value = value;
    this.onChange(value);
  }

  // Quando o input perde o foco
  handleBlur() {
    this.onTouched();
  }
}
