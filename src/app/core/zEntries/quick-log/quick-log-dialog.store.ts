import { Injectable, signal } from '@angular/core';
import { GlobalHostRegistry } from '../entry-log/global-host';
import type { EntryLogGame } from '../entry-log/entry-log.types';

export type QuickLogOpenOptions = {
  /** Texto inicial da busca. */
  query?: string;
  /** Pula a busca e vai direto à escolha do status deste jogo. */
  game?: EntryLogGame;
};

export type QuickLogSession = QuickLogOpenOptions & {
  id: number;
  /** Quem abriu: recebe o foco de volta, inclusive depois da folha. */
  returnFocus: HTMLElement | null;
};

/** Estado do diálogo "Registrar". A API pública é `QuickLogDialog`. */
@Injectable({ providedIn: 'root' })
export class QuickLogDialogStore {
  readonly session = signal<QuickLogSession | null>(null);
  private sequence = 0;

  open(options: QuickLogOpenOptions = {}, returnFocus: HTMLElement | null = null) {
    this.session.set({ ...options, id: ++this.sequence, returnFocus });
  }

  close() {
    this.session.set(null);
  }
}

@Injectable({ providedIn: 'root' })
export class QuickLogDialogHostRegistry extends GlobalHostRegistry {}
