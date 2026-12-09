import type { GameRow } from '../../games/game.types';
import type { ZEntryRow } from '../zEntries.types';

/** Dados mínimos de um jogo para registrar: serve linha completa ou compacta. */
export type EntryLogGame = Pick<GameRow, '$id' | 'name'> &
  Partial<
    Pick<
      GameRow,
      'slug' | 'coverUrl' | 'releaseYear' | 'releaseDate' | 'rawReleaseDate'
    >
  >;

/** Status que abrem a folha de registro (os de jogatina). */
export type EntryLogPlayedStatus = 'completed' | 'playing' | 'dropped';
export type EntryLogStatus = EntryLogPlayedStatus | 'backlog' | 'wishlist';

export const PLAYED_STATUSES: readonly EntryLogPlayedStatus[] = [
  'completed',
  'playing',
  'dropped',
];

export const STATUS_LABELS: Record<EntryLogStatus, string> = {
  completed: 'Zerei',
  playing: 'Jogando',
  dropped: 'Dropei',
  backlog: 'Biblioteca',
  wishlist: 'Desejos',
};

export type EntryLogSheetOptions = {
  /**
   * Salva este status agora, com um toque, e abre a folha já com ele. Se o
   * jogo já estiver nesse status nada é regravado (não desmarca).
   */
  status?: EntryLogPlayedStatus | 'backlog';
  /** Registro já conhecido pelo chamador; evita uma nova leitura. */
  entry?: ZEntryRow | null;
  /** Quem recebe o foco ao fechar (padrão: o elemento focado ao abrir). */
  returnFocus?: HTMLElement | null;
};

export type EntryLogSheetResult = {
  /** Registro mais recente conhecido ao fechar (status e detalhes). */
  entry: ZEntryRow | null;
  /** `true` quando os detalhes (diário, nota ou anotação) foram salvos. */
  detailsSaved: boolean;
  /** Nota em estrelas salva nesta abertura, se mudou. */
  rating: number | null;
};

export type EntryLogSaved = {
  entry: ZEntryRow | null;
  note: string | null;
  rating: number | null;
  detailsSaved: boolean;
};
