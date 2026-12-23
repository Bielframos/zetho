import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UiLoading } from '../../shared/ui/loading';
import { UiModal } from '../../shared/ui/modal/modal';
import { SeoService } from '../system/seo/seo.service';
import { ClubMonth } from './club-month';
import { ClubVoting } from './club-voting';
import { GameClubStore } from './game-club.store';

@Component({
  selector: 'app-game-club',
  providers: [GameClubStore],
  imports: [ClubMonth, ClubVoting, RouterLink, UiLoading, UiModal],
  templateUrl: './game-club.html',
})
export class GameClubPage {
  readonly store = inject(GameClubStore);
  readonly voting = inject(ActivatedRoute).snapshot.data['voting'] === true;
  readonly helpOpen = signal(false);

  constructor() {
    inject(SeoService).apply({
      title: this.voting
        ? 'Votação · Clube do Jogo | Zetho'
        : 'Clube do Jogo | Zetho',
      description: this.voting
        ? 'Sugira jogos e vote no próximo desafio da comunidade do Zetho.'
        : 'Descubra o jogo do mês, veja quem vai jogar e entre no desafio do Zetho.',
      canonical: this.voting ? '/clube-do-jogo/votacao' : '/clube-do-jogo',
      robots: 'index,follow',
    });
  }
}
