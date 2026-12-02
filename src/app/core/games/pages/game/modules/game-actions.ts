import { Component, computed, inject, input, output, signal } from '@angular/core';
import { UiModal } from '../../../../../shared/ui/modal/modal';
import { UiLoading } from '../../../../../shared/ui/loading';
import { AuthStore } from '../../../../auth/auth.store';
import { GameController } from '../../../game.controller';
import { listCoverPreviews, ListsController } from '../../../../lists/lists.controller';
import { GameRow } from '../../../game.types';

@Component({
  selector: 'ui-game-actions',
  standalone: true,
  template: `
    <div class="flex flex-col items-center gap-1">
    <!-- Ação de curtida -->
    <button
      (click)="handleLike()"
      class="ui-ghost-btn"
      data-size="icon"
      [aria-label]="gameController.zEntry()?.liked ? 'Descurtir' : 'Curtir'"
    >
      @if (gameController.zEntry()?.liked) {
        <i class="ph-fill ph-heart text-danger"></i>
      } @else {
        <i class="ph ph-heart"></i>
      }
    </button>

    <!-- Ação de hype (apenas para jogos ainda não lançados) -->
    @if (gameController.isUpcoming()) {
      <button
        (click)="handleHype()"
        class="ui-ghost-btn"
        data-size="icon"
        [aria-label]="gameController.zEntry()?.hyped ? 'Remover hype' : 'Hypar'"
      >
        @if (gameController.zEntry()?.hyped) {
          <i class="ph-fill ph-fire text-warning"></i>
        } @else {
          <i class="ph ph-fire"></i>
        }
      </button>
    }

    <!-- Ação de notificações -->
    <button
      (click)="gameController.toggleNotifications()"
      class="ui-ghost-btn"
      data-size="icon"
      [disabled]="gameController.updatingNotifications()"
      [aria-label]="
        gameController.notificationsEnabled()
          ? 'Desativar notificações'
          : 'Ativar notificações'
      "
    >
      @if (gameController.notificationsEnabled()) {
        <i class="ph-fill ph-bell-ringing text-link"></i>
      } @else {
        <i class="ph ph-bell"></i>
      }
    </button>

    <!-- Ações de lista de desejos -->
    <button
      (click)="
        gameController.handleEntry({
          action: 'updateStatus',
          value: 'wishlist',
        })
      "
      class="ui-ghost-btn"
      data-size="icon"
    >
      @if (gameController.zEntry()?.status === 'wishlist') {
        <i class="ph-fill ph-shopping-bag-open text-link"></i>
      } @else {
        <i class="ph ph-shopping-bag"></i>
      }
    </button>

    <!-- Compartilhar (apenas quando o jogo foi zerado) -->
    @if (gameController.zEntry()?.status === 'completed') {
      <button
        (click)="share.emit()"
        class="ui-ghost-btn"
        data-size="icon"
        aria-label="Compartilhar"
      >
        <i class="ph ph-share-network"></i>
      </button>
    }

    <!-- Modal para registro do jogo em uma lista -->
    <button
      type="button"
      class="ui-ghost-btn"
      data-size="icon"
      aria-label="Adicionar a uma lista"
      [disabled]="!profile || savingList()"
      (click)="openListPicker()"
    >
      <i class="ph ph-list-plus" aria-hidden="true"></i>
    </button>
    <ui-modal
      [(isOpen)]="listPickerOpen"
      title="Selecione uma lista"
      actionLabel="Salvar na lista"
      [divided]="false"
      [loading]="savingList()"
      [submitDisabled]="!selectedList() || savingList()"
      (submit)="handleAddToList($event)"
    >
      @if (listOptions().length) {
        <fieldset [disabled]="savingList()" class="min-w-0">
          <legend class="sr-only">Minhas listas</legend>
          <div class="divide-y divide-gray-6">
            @for (option of listOptions(); track option.list.$id) {
              <label
                class="flex min-w-0 cursor-pointer items-center gap-3 px-2 py-3 text-gray-12 transition-colors hover:bg-gray-3 has-checked:bg-blue-4"
              >
                <input
                  type="radio"
                  name="game-list"
                  class="size-4 shrink-0 cursor-pointer accent-blue-9 focus-visible:ring-2 focus-visible:ring-focus-ring"
                  [checked]="selectedListId() === option.list.$id"
                  (change)="selectedListId.set(option.list.$id); listError.set('')"
                />
                <span class="min-w-0 flex-1 wrap-anywhere">{{ option.list.title }}</span>
                <span class="flex w-16 shrink-0 justify-end -space-x-4" aria-hidden="true">
                  @for (cover of option.covers; track $index) {
                    <img [src]="cover.url" alt="" loading="lazy" class="h-11 w-8 rounded-sm object-cover shadow-sm" />
                  } @empty {
                    <span class="flex h-11 w-8 items-center justify-center rounded-sm bg-gray-3 text-gray-10">
                      <i class="ph ph-list-dashes"></i>
                    </span>
                  }
                </span>
              </label>
            }
          </div>
        </fieldset>
        @if (listController.hasMore()) {
          <div class="flex justify-center pt-3">
            <button
              type="button"
              class="ui-secondary-btn"
              [disabled]="listController.loading() || savingList()"
              (click)="loadLists(true)"
            >
              {{ listController.loading() ? 'Carregando…' : 'Carregar mais' }}
            </button>
          </div>
        }
      } @else if (listController.loading()) {
        <ui-loading variant="subtle" fallback="Carregando suas listas…" />
      } @else if (listController.error()) {
        <p class="py-4 text-sm text-gray-11" role="alert">Não foi possível carregar suas listas.</p>
        <button type="button" class="ui-secondary-btn" (click)="loadLists()">Tentar novamente</button>
      } @else {
        <p class="py-4 text-gray-11">Você ainda não tem nenhuma lista.</p>
      }
      @if (listError(); as error) {
        <p class="pt-3 text-sm text-danger" role="alert">{{ error }}</p>
      }
    </ui-modal>
    </div>
  `,
  host: {
    class: 'contents',
  },
  imports: [UiModal, UiLoading],
})
export class UiGameActions {
  authStore = inject(AuthStore);
  gameController = inject(GameController);
  listController = inject(ListsController);
  game = input<GameRow | null>();
  share = output<void>();
  isLiking = signal(false);
  isHyping = signal(false);

  get profile() {
    return this.authStore.profile();
  }

  readonly listPickerOpen = signal(false);
  readonly savingList = signal(false);
  readonly listError = signal('');
  readonly selectedListId = signal<string | null>(null);
  readonly listOptions = computed(() =>
    this.listController.lists()
      .filter((list) => list.ownerFingerprint === this.profile?.fingerprint)
      .map((list) => ({ list, covers: listCoverPreviews(list) })),
  );
  readonly selectedList = computed(() =>
    this.listOptions().find(({ list }) => list.$id === this.selectedListId())?.list,
  );

  openListPicker() {
    this.selectedListId.set(null);
    this.listError.set('');
    this.listPickerOpen.set(true);
    this.loadLists();
  }

  loadLists(loadMore = false) {
    const ownerFingerprint = this.profile?.fingerprint;
    if (ownerFingerprint) void this.listController.loadLists({ ownerFingerprint, loadMore });
  }

  async handleAddToList({ close }: { close: () => void }) {
    const list = this.selectedList();
    const game = this.game();
    if (!list || !game || this.savingList()) return;

    this.savingList.set(true);
    this.listError.set('');
    try {
      const result = await this.listController.addItem({ list, game });
      if (result) close();
      else this.listError.set('Não foi possível salvar o jogo na lista. Tente novamente.');
    } finally {
      this.savingList.set(false);
    }
  }

  async handleLike() {
    if (!this.authStore.isAuthenticated()) return;

    this.isLiking.set(true);

    try {
      await this.gameController.handleEntry({
        action: 'like',
        value: !this.gameController.zEntry()?.liked,
      });
    } finally {
      this.isLiking.set(false);
    }
  }

  async handleHype() {
    if (!this.authStore.isAuthenticated()) return;
    if (!this.gameController.isUpcoming()) return;

    this.isHyping.set(true);

    try {
      await this.gameController.handleEntry({
        action: 'hype',
        value: !this.gameController.zEntry()?.hyped,
      });
    } finally {
      this.isHyping.set(false);
    }
  }
}
