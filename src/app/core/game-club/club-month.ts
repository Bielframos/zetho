import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiGameBackdrop } from '../../shared/ui/game-backdrop';
import { UiGameCard } from '../../shared/ui/game-card/game-card';
import { UiLoading } from '../../shared/ui/loading';
import { UiModal } from '../../shared/ui/modal/modal';
import { ShaderBackground } from '../../shared/ui/shader-background';
import type { GameRow } from '../games/game.types';
import { day, month } from './club-dates';
import { GameClubStore } from './game-club.store';
import type { GameClub } from './game-club.types';

@Component({
  selector: 'app-club-month',
  imports: [
    RouterLink,
    UiGameBackdrop,
    UiGameCard,
    UiLoading,
    UiModal,
    ShaderBackground,
  ],
  templateUrl: './club-month.html',
})
export class ClubMonth {
  readonly club = input.required<GameClub>();
  readonly store = inject(GameClubStore);
  readonly leaveOpen = signal(false);
  readonly failedAvatars = signal<ReadonlySet<string>>(new Set());
  readonly day = day;
  readonly month = month;
  readonly preview = computed(() => {
    const { cycle, poll } = this.club();
    const target = month(poll.targetCycle);
    const premiere = poll.targetCycle === '2027-01';
    const label = premiere
      ? `Estreia em 1º de ${target}`
      : month(cycle, true);

    if (poll.status === 'closed') {
      return poll.winner
        ? {
            label,
            title: `Em ${target}, vamos jogar ${poll.winner.name}`,
            description: `A comunidade escolheu! Entre no desafio a partir de 1º de ${target}.`,
          }
        : {
            label: month(cycle, true),
            title: 'Votação encerrada',
            description: `Não houve sugestões para ${target}.`,
          };
    }

    const intro = premiere
      ? 'Um jogo por mês, cada um no seu ritmo.'
      : `Ainda não há jogo para ${month(cycle)}.`;
    return {
      label,
      title: premiere
        ? 'Qual vai ser nosso primeiro jogo?'
        : `O que vamos jogar em ${target}?`,
      description: poll.status === 'open'
        ? `${intro} Sugira um jogo e vote no seu favorito.`
        : intro,
    };
  });

  // A capa em modo de leitura usa somente a projeção do catálogo.
  readonly cover = computed(() => this.club().game as GameRow | null);
  readonly winnerCover = computed(() => {
    const { poll } = this.club();
    return poll.status === 'closed' ? (poll.winner as GameRow | null) : null;
  });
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
