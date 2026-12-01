import { Injectable, inject } from '@angular/core';
import { SocialApi } from '../../../shared/infra/social-api';
import type { ProfileStats } from './profile-stats.types';

/** Leitura pública (sem sessão) das estatísticas agregadas pela API. */
@Injectable({ providedIn: 'root' })
export class ProfileStatsService {
  private readonly api = inject(SocialApi);

  stats(fingerprint: string) {
    return this.api.requestPublic<ProfileStats>(
      `profile/${encodeURIComponent(fingerprint)}/stats`,
    );
  }
}
