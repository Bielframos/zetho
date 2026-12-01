import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../../../auth/auth.store';
import { GameController } from '../../../game.controller';
import { UiEntryLogForm } from '../../../../zEntries/entry-log/entry-log-form';
import { EntryLogSaved } from '../../../../zEntries/entry-log/entry-log.types';
import { GameQuickEntryStore } from '../../../../../shared/ui/game-card/game-quick-entry.store';

/** Aba "Meu registro": o mesmo formulário da folha de registro, embutido. */
@Component({
  selector: 'ui-my-playthrough',
  standalone: true,
  imports: [RouterLink, UiEntryLogForm],
  template: `
    @if (!auth.isAuthenticated()) {
      <section class="space-y-5 p-4">
        <p class="text-gray-11">Entre para registrar sua jogatina.</p>
        <a routerLink="/entrar" class="ui-primary-btn">Entrar</a>
      </section>
    } @else if (controller.loading() || !controller.game()) {
      <section class="p-4">
        <p class="text-gray-11">Carregando sua jogatina...</p>
      </section>
    } @else {
      @for (game of [controller.game()!]; track game.$id) {
        <ui-entry-log-form
          variant="inline"
          [game]="game"
          [entry]="controller.zEntry()"
          [statusPending]="controller.updating()"
          (saved)="onSaved($event)"
        />
      }
    }
  `,
})
export class UiMyPlaythrough {
  auth = inject(AuthStore);
  controller = inject(GameController);
  private quick = inject(GameQuickEntryStore);

  onSaved(saved: EntryLogSaved) {
    const current = this.controller.zEntry();
    if (saved.detailsSaved && saved.entry && current) {
      const next = { ...current, ...saved.entry, status: current.status };
      this.controller.zEntry.set(next);
      this.quick.remember(next);
    }
    if (saved.rating != null) void this.controller.refreshGameRating();
  }
}
