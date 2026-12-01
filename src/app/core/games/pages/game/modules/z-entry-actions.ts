import { Component, inject } from '@angular/core';
import { GameController } from '../../../game.controller';
import { GameRow } from '../../../game.types';
import { UiStatusPicker, PickerStatus } from '../../../../zEntries/status-picker/status-picker';
import { EntryLogSheet } from '../../../../zEntries/entry-log/entry-log-sheet.service';
import {
  EntryLogPlayedStatus,
  PLAYED_STATUSES,
} from '../../../../zEntries/entry-log/entry-log.types';

@Component({
  selector: 'ui-z-entry-actions',
  standalone: true,
  imports: [UiStatusPicker],
  template: `
    <ui-status-picker
      [status]="controller.zEntry()?.status"
      [busy]="isCoolingDown"
      (picked)="onStatusAction($event)"
    />
  `,
  host: {
    class: 'block w-full',
  },
})
export class UiZEntryActions {
  controller = inject(GameController);

  isCoolingDown = false;
  cooldownDurationMs = 1500;
  private sheet = inject(EntryLogSheet);

  onStatusAction(actionKey: PickerStatus) {
    if (this.isCoolingDown) return;

    this.isCoolingDown = true;
    const game = this.controller.game();
    // Só Zerei/Jogando/Dropei ao marcar (não ao desmarcar) oferecem a folha.
    const offersSheet =
      PLAYED_STATUSES.includes(actionKey as EntryLogPlayedStatus) &&
      this.controller.zEntry()?.status !== actionKey;
    // O status é salvo com um toque, como sempre; a folha vem depois e é opcional.
    void this.controller
      .handleEntry({ action: 'updateStatus', value: actionKey })
      .then(() => {
        if (
          offersSheet &&
          game &&
          this.controller.game()?.$id === game.$id &&
          this.controller.zEntry()?.status === actionKey
        )
          void this.openSheet(game);
      });

    window.setTimeout(() => {
      this.isCoolingDown = false;
    }, this.cooldownDurationMs);
  }

  private async openSheet(game: GameRow) {
    const result = await this.sheet.open(game, {
      entry: this.controller.zEntry(),
    });
    const current = this.controller.zEntry();
    if (
      this.controller.game()?.$id !== game.$id ||
      !current ||
      !result.detailsSaved ||
      !result.entry
    ) {
      if (result.rating != null && this.controller.game()?.$id === game.$id)
        void this.controller.refreshGameRating();
      return;
    }
    // Só os detalhes do diário vêm da folha; o status continua o da página.
    this.controller.zEntry.set({
      ...current,
      ...result.entry,
      status: current.status,
    });
    if (result.rating != null) void this.controller.refreshGameRating();
  }
}
