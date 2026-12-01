import { Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { UiLoading } from '../../../shared/ui/loading';

/** Ajuda e erros do campo de gamertag, compartilhados entre cadastro e login social. */
@Component({
  selector: 'app-gamertag-help',
  imports: [UiLoading],
  host: { class: 'mt-2 block px-4 text-xs leading-5', 'aria-live': 'polite' },
  template: `
    @let gamertag = control();
    @if (gamertag.pending) {
    <p class="flex items-center gap-2 text-gray-11">
      <ui-loading [inline]="true" size="sm" /> Verificando disponibilidade…
    </p>
    } @else if (gamertag.touched && serverError()) {
    <p class="text-danger">{{ serverError() }}</p>
    } @else if (gamertag.touched && gamertag.errors?.['gamertagTaken']) {
    <p class="text-danger">Essa gamertag já está em uso. Tente outra.</p>
    } @else if (gamertag.touched && gamertag.errors?.['gamertagCheckFailed']) {
    <p class="text-danger">
      Não foi possível verificar a gamertag. Edite o campo e tente novamente.
    </p>
    } @else if (gamertag.touched && gamertag.hasError('required')) {
    <p class="text-danger">Escolha uma gamertag.</p>
    } @else if (gamertag.invalid && gamertag.touched) {
    <p class="text-danger">Use pelo menos 3 caracteres: letras, números ou _.</p>
    } @else if (gamertag.valid && gamertag.dirty) {
    <p class="text-success">Gamertag disponível.</p>
    } @else {
    <p class="text-gray-11">
      Como você aparece no Zetho. Use letras, números ou _.
    </p>
    }
  `,
})
export class GamertagHelp {
  readonly control = input.required<AbstractControl>();

  serverError() {
    const error = this.control().errors?.['server'];
    return typeof error === 'string' ? error : null;
  }
}
