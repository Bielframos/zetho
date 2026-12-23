import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  UiCombobox,
  UiComboboxOption,
  UiComboboxSearch,
} from '../../shared/ui/combobox/combobox';
import { UiLoading } from '../../shared/ui/loading';
import { UiModal } from '../../shared/ui/modal/modal';
import { GameService } from '../games/games.service';
import { day, month } from './club-dates';
import { GameClubStore } from './game-club.store';
import type { GameClub } from './game-club.types';

@Component({
  selector: 'app-club-voting',
  imports: [RouterLink, UiCombobox, UiLoading, UiModal],
  templateUrl: './club-voting.html',
})
export class ClubVoting {
  readonly club = input.required<GameClub>();
  readonly store = inject(GameClubStore);
  private readonly catalog = inject(GameService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private searchId = 0;

  readonly day = day;
  readonly target = computed(() => month(this.club().poll.targetCycle));
  readonly poll = computed(() => this.club().poll);
  readonly total = computed(() =>
    this.poll().suggestions.reduce((sum, item) => sum + item.votes, 0),
  );
  readonly leader = computed(() => this.poll().suggestions[0]);
  readonly savingVote = computed(() => {
    const action = this.store.pending();
    if (action?.kind === 'vote') return action.gameId;
    if (action?.kind === 'unvote') return this.poll().myVoteGameId;
    return null;
  });

  readonly suggesting = signal(false);
  readonly selection = signal<UiComboboxOption[]>([]);
  readonly searchError = signal(false);
  readonly queued = computed(
    () => new Set(this.poll().suggestions.map(({ game }) => game.$id)),
  );
  readonly existing = computed(() =>
    this.queued().has(this.selection()[0]?.id),
  );

  readonly search: UiComboboxSearch = async (query) => {
    const current = ++this.searchId;
    this.searchError.set(false);
    try {
      const { rows } = await this.catalog.searchGame(query, { pageSize: 12 });
      return rows
        .filter((game) => game.$id !== this.club().game?.$id)
        .map((game) => ({
          id: game.$id,
          label: game.name,
          description: [
            game.releaseYear,
            this.queued().has(game.$id) ? 'Na fila' : '',
          ]
            .filter(Boolean)
            .join(' · '),
          imageUrl: game.coverUrl,
          imageShape: 'cover' as const,
        }));
    } catch {
      if (current === this.searchId) this.searchError.set(true);
      return [];
    }
  };

  openPicker() {
    ++this.searchId;
    this.selection.set([]);
    this.searchError.set(false);
    this.suggesting.set(true);
  }

  async submit() {
    const gameId = this.selection()[0]?.id;
    if (!gameId || this.store.pending()) return;
    this.suggesting.set(false);
    if (
      !this.existing() &&
      !(await this.store.update({ kind: 'suggest', gameId }))
    )
      return;
    afterNextRender(
      () => {
        const row = this.document.getElementById('club-vote-' + gameId);
        row?.scrollIntoView({ block: 'center' });
        row?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  toggleVote(gameId: string) {
    void this.store.update(
      this.poll().myVoteGameId === gameId
        ? { kind: 'unvote' }
        : { kind: 'vote', gameId },
    );
  }
}
