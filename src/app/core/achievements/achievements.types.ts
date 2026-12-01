/** Item do catálogo de insígnias de um perfil (`GET achievements/:id/badges/catalog`). */
export interface BadgeCatalogItem {
  id: string;
  name: string;
  description: string;
  threshold: number;
  rewardZCoins: number;
  progress: number;
  unlockedAt: string | null;
  showcased: boolean;
  number: number | null;
}

export interface BadgeShowcaseItem {
  id: string;
  name: string;
  description: string;
  unlockedAt: string | null;
  number: number | null;
}

/** `items` chegou depois: versões antigas da API devolvem só `badges`. */
export interface BadgeShowcaseResponse {
  profileId: string;
  badges: string[];
  items?: BadgeShowcaseItem[];
}

export const SHOWCASE_LIMIT = 4;

/** Ícone de cada insígnia; Fundador usa a arte própria. */
export const BADGE_ICONS: Record<string, string> = {
  soulslike_3: 'ph-sword',
  reviews_5: 'ph-pen-nib',
  sessions_3: 'ph-users-three',
};

/** Nomes usados só quando a API ainda não devolve `items` na vitrine. */
export const BADGE_FALLBACK_NAMES: Record<string, string> = {
  founder: 'Fundador',
  soulslike_3: 'Desbravador de Soulslike',
  reviews_5: 'Crítico Ativo',
  sessions_3: 'Líder de Esquadrão',
};
