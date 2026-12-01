/**
 * Espelho do contrato da API (`zetho-api/src/modules/profile/profile-stats.types.ts`).
 * `GET profile/:fingerprint/stats`.
 */

export interface StatsCoverage {
  entriesRead: number;
  ratingsRead: number;
  entryLimit: number;
  ratingLimit: number;
  /** Teto de leitura atingido: os números consideram os registros mais recentes. */
  partial: boolean;
}

export interface StatsGenre {
  id: string;
  slug: string;
  name: string;
  count: number;
}

export interface StatsPlatform {
  key: string;
  name: string;
  count: number;
}

export interface ProfileStats {
  profile: { id: string; gamertag: string };
  generatedAt: string;
  coverage: StatsCoverage;
  totals: {
    games: number;
    completed: number;
    playing: number;
    backlog: number;
    dropped: number;
    playtimeMinutes: number;
    gamesWithPlaytime: number;
    replays: number;
  };
  completedByYear: { year: number; count: number }[];
  undatedCompleted: number;
  topGenres: StatsGenre[];
  topPlatforms: StatsPlatform[];
  ratings: {
    count: number;
    average: number | null;
    distribution: { value: number; count: number }[];
  };
  completionTypes: { type: string; count: number }[];
}
