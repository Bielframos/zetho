import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import {
  UiCombobox,
  UiComboboxOption,
  UiComboboxSearch,
} from '../../../../../shared/ui/combobox/combobox';
import { UiModal } from '../../../../../shared/ui/modal/modal';
import { GameRow } from '../../../../../types';
import { GameService } from '../../../../games/games.service';
import { ListController } from '../../../../lists/list.controller';
import { ListsController } from '../../../../lists/lists.controller';
import { ZereiListRow } from '../../../../lists/lists.type';
import { NotificationStore } from '../../../../system/notifications/notification.store';

@Component({
  selector: 'app-list-add-game',
  imports: [UiCombobox, UiModal],
  template: `
    <button
      type="button"
      class="ui-ghost-btn size-11 shrink-0"
      data-size="icon"
      aria-label="Adicionar jogo"
      title="Adicionar jogo"
      [disabled]="saving() || listController.loading()"
      (click)="openPicker()"
    >
      <i class="ph ph-plus" aria-hidden="true"></i>
    </button>

    <ui-modal
      [(isOpen)]="open"
      title="Adicionar jogo"
      actionLabel="Adicionar à lista"
      [divided]="false"
      [loading]="saving()"
      [submitDisabled]="!selection().length || saving() || listController.loading()"
      (submit)="addGame($event)"
    >
      @if (open()) {
        <ui-combobox
          label="Buscar jogo"
          placeholder="Busque pelo nome do jogo"
          emptyText="Nenhum jogo encontrado."
          listLayout="inline"
          [minQueryLength]="2"
          [search]="searchGames"
          [(selectedOptions)]="selection"
        />
      }
      @if (error(); as message) {
        <p class="pt-3 text-sm text-danger" role="alert">{{ message }}</p>
      }
    </ui-modal>
  `,
})
export class ListAddGame {
  readonly list = input.required<ZereiListRow>();
  readonly listController = inject(ListController);
  private readonly lists = inject(ListsController);
  private readonly games = inject(GameService);
  private readonly notification = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly catalog = new Map<string, GameRow>();

  readonly open = signal(false);
  readonly saving = signal(false);
  readonly selection = signal<UiComboboxOption[]>([]);
  readonly error = signal('');

  readonly searchGames: UiComboboxSearch = async (query) => {
    const result = await this.games.searchGame(query, { pageSize: 8 });
    return result.rows.map((game) => {
      this.catalog.set(game.$id, game);
      return {
        id: game.$id,
        label: game.name,
        imageUrl: game.coverUrl,
        imageShape: 'cover' as const,
      };
    });
  };

  openPicker() {
    this.catalog.clear();
    this.selection.set([]);
    this.error.set('');
    this.open.set(true);
  }

  async addGame({ close }: { close: () => void }) {
    const game = this.catalog.get(this.selection()[0]?.id);
    const list = this.list();
    if (!game || this.saving() || this.listController.loading()) return;

    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.lists.addItem({ list, game });
      if (this.destroyRef.destroyed) return;
      if (result) {
        this.listController.recordAddedItem(result.updatedList, result.newItem, game);
        this.notification.show({ message: 'Jogo adicionado à lista.', type: 'success' });
        close();
      } else {
        this.error.set('Não foi possível adicionar o jogo. Tente novamente.');
      }
    } finally {
      this.saving.set(false);
    }
  }
}
