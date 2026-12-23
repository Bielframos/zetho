import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiGameBackdrop } from '../../shared/ui/game-backdrop';
import { UiGameCard } from '../../shared/ui/game-card/game-card';
import { UiLoading } from '../../shared/ui/loading';
import { UiModal } from '../../shared/ui/modal/modal';
import type { GameRow } from '../games/game.types';
import { day, month } from './club-dates';
import { GameClubStore } from './game-club.store';
import type { GameClub } from './game-club.types';

@Component({
  selector: 'app-club-month',
  imports: [RouterLink, UiGameBackdrop, UiGameCard, UiLoading, UiModal],
  templateUrl: './club-month.html',
})
export class ClubMonth {
  readonly club = input.required<GameClub>();
  readonly store = inject(GameClubStore);
  readonly leaveOpen = signal(false);
  readonly failedAvatars = signal<ReadonlySet<string>>(new Set());
  readonly day = day;
  readonly month = month;
  // A capa em modo de leitura usa somente a projeção do catálogo.
  readonly cover = computed(() => this.club().game as GameRow | null);
  readonly metadata = computed(() => {
    const game = this.club().game;
    return [game?.releaseYear, game?.developer, game?.genre]
      .filter(Boolean)
      .join(' · ');
  });

  avatarFailed(id: string) {
    this.failedAvatars.update((ids) => new Set([...ids, id]));
  }

  leave() {
    this.leaveOpen.set(false);
    void this.store.update({ kind: 'leave' });
  }
}
