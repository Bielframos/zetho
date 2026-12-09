/**
 * Índice de compatibilidade entre dois perfis (0 a 100).
 *
 * Em palavras: 40% do índice mede quanto as bibliotecas se sobrepõem (jogos
 * em comum divididos pelo tamanho da menor biblioteca, contando no mínimo 10
 * jogos) e 60% mede quão próximas são as notas nos jogos que os dois
 * avaliaram (100% menos a diferença média em estrelas dividida pela maior
 * diferença possível, 4,5). Com menos de 3 notas em comum, o índice usa só
 * a sobreposição; com menos de 3 jogos em comum, não há índice.
 *
 * Função pura: a mesma entrada sempre gera o mesmo resultado.
 */

/** Ingredientes devolvidos pela API em `GET profile/:gamertag/compare`. */
export interface ComparisonSummary {
  myGames: number;
  otherGames: number;
  commonGames: number;
  commonRated: number;
  ratingDifferenceSum: number;
}

export const COMPAT_MIN_COMMON = 3;
export const COMPAT_MIN_RATED = 3;
export const COMPAT_MIN_LIBRARY = 10;
export const COMPAT_MAX_RATING_GAP = 4.5;
export const COMPAT_OVERLAP_WEIGHT = 0.4;
export const COMPAT_RATING_WEIGHT = 0.6;

export type Compatibility =
  | { status: 'few'; commonGames: number; needed: number }
  | {
      status: 'ready';
      score: number;
      label: string;
      /** Sobreposição das bibliotecas, 0 a 100. */
      overlap: number;
      /** Proximidade das notas, 0 a 100; `null` quando não entrou no cálculo. */
      agreement: number | null;
      /** Diferença média das notas, em estrelas. */
      averageGap: number | null;
      commonGames: number;
      commonRated: number;
      /** Tamanho considerado da menor biblioteca (no mínimo 10). */
      libraryBase: number;
    };

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const safe = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export function compatibilityLabel(score: number): string {
  if (score >= 80) return 'Almas gêmeas nos games';
  if (score >= 60) return 'Muita afinidade';
  if (score >= 40) return 'Boa afinidade';
  if (score >= 20) return 'Alguma afinidade';
  return 'Gostos bem diferentes';
}

export function compatibility(summary: ComparisonSummary): Compatibility {
  const commonGames = Math.floor(safe(summary.commonGames));
  if (commonGames < COMPAT_MIN_COMMON)
    return { status: 'few', commonGames, needed: COMPAT_MIN_COMMON };

  const libraryBase = Math.max(
    COMPAT_MIN_LIBRARY,
    Math.min(Math.floor(safe(summary.myGames)), Math.floor(safe(summary.otherGames))),
  );
  const overlap = clamp(commonGames / libraryBase);

  const commonRated = Math.floor(safe(summary.commonRated));
  const usesRatings = commonRated >= COMPAT_MIN_RATED;
  const averageGap = commonRated
    ? Math.min(COMPAT_MAX_RATING_GAP, safe(summary.ratingDifferenceSum) / commonRated)
    : null;
  const agreement = usesRatings && averageGap !== null
    ? clamp(1 - averageGap / COMPAT_MAX_RATING_GAP)
    : null;

  const score = Math.round(
    100 *
      (agreement === null
        ? overlap
        : COMPAT_OVERLAP_WEIGHT * overlap + COMPAT_RATING_WEIGHT * agreement),
  );

  return {
    status: 'ready',
    score,
    label: compatibilityLabel(score),
    overlap: Math.round(overlap * 100),
    agreement: agreement === null ? null : Math.round(agreement * 100),
    averageGap: averageGap === null ? null : Math.round(averageGap * 10) / 10,
    commonGames,
    commonRated,
    libraryBase,
  };
}
