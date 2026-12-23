import { Injectable, inject } from '@angular/core';
import { SocialApi } from '../../shared/infra/social-api';
import type { ClubAction, GameClub } from './game-club.types';

@Injectable({ providedIn: 'root' })
export class GameClubService {
  private readonly api = inject(SocialApi);

  get(authenticated: boolean, current: () => boolean) {
    return authenticated
      ? this.api.request<GameClub>('game-club', 'GET', undefined, current)
      : this.api.requestPublic<GameClub>('game-club');
  }

  update(cycle: string, action: ClubAction, current: () => boolean) {
    const path = 'game-club/' + encodeURIComponent(cycle);
    switch (action.kind) {
      case 'join':
      case 'leave':
        return this.api.request<void>(
          path + '/membership',
          action.kind === 'join' ? 'PUT' : 'DELETE',
          undefined,
          current,
        );
      case 'suggest':
        return this.api.request<void>(
          path + '/suggestions/' + encodeURIComponent(action.gameId),
          'PUT',
          undefined,
          current,
        );
      case 'vote':
        return this.api.request<void>(
          path + '/vote',
          'PUT',
          { gameId: action.gameId },
          current,
        );
      case 'unvote':
        return this.api.request<void>(
          path + '/vote',
          'DELETE',
          undefined,
          current,
        );
    }
  }
}
