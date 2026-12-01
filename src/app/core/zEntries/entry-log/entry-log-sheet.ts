import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { UiSheet } from '../../../shared/ui/sheet.directive';
import { EntryLogSheetHostRegistry } from './entry-log-sheet.host';
import { UiLoading } from '../../../shared/ui/loading';
import { UiZethoIcon } from '../../../shared/ui/zetho-icon';
import { NotificationStore } from '../../system/notifications/notification.store';
import { UiEntryLogForm } from './entry-log-form';
import { EntryLogSession, EntryLogSheetStore } from './entry-log-sheet.store';
import { EntryLogSaved } from './entry-log.types';

const STATUS_VIEW: Record<string, { label: string; icon: string }> = {
  completed: { label: 'Zerado', icon: '' },
  playing: { label: 'Jogando', icon: 'ph-fill ph-game-controller' },
  dropped: { label: 'Dropado', icon: 'ph-fill ph-x-circle' },
  backlog: { label: 'Na biblioteca', icon: 'ph-fill ph-books' },
  wishlist: { label: 'Nos desejos', icon: 'ph-fill ph-shopping-bag-open' },
};

/**
 * Folha de registro global. Montada uma vez (pelo serviço `EntryLogSheet` ou
 * declarada em um template) e controlada pelo `EntryLogSheetStore`.
 */
@Component({
  selector: 'ui-entry-log-sheet',
  standalone: true,
  imports: [UiSheet, UiEntryLogForm, UiLoading, UiZethoIcon],
  template: `
    <dialog
      uiSheet
      [sheetOpen]="open()"
      [sheetReturnFocus]="view()?.returnFocus"
      (sheetOpenChange)="onOpenChange($event)"
      aria-labelledby="entry-log-sheet-title"
      class="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md border-0 border-l border-gray-4 bg-gray-1 p-0 text-gray-12 open:flex open:flex-col"
    >
      @if (view(); as session) {
        <header
          class="flex shrink-0 items-start gap-3 border-b border-gray-6 px-4 py-4"
        >
          @if (session.game.coverUrl) {
            <img
              [src]="session.game.coverUrl"
              alt=""
              class="h-16 w-11 shrink-0 rounded object-cover"
            />
          } @else {
            <div
              class="background-pattern flex h-16 w-11 shrink-0 items-center justify-center rounded border border-gray-6"
              aria-hidden="true"
            >
              <i class="ph ph-game-controller text-gray-10"></i>
            </div>
          }
          <div
            #heading
            class="min-w-0 flex-1 rounded focus:outline-none"
            tabindex="-1"
          >
            <p class="text-xs text-gray-10">Seu registro</p>
            <h2
              id="entry-log-sheet-title"
              class="truncate text-xl leading-tight text-gray-12"
            >
              {{ session.game.name }}
            </h2>
            <p
              class="mt-1 flex items-center gap-1.5 text-sm text-gray-11"
              role="status"
            >
              @if (session.statusSave === 'saving') {
                <ui-loading [inline]="true" size="sm" fallback="Salvando status…" />
              } @else if (statusView(); as status) {
                @if (session.entry?.status === 'completed') {
                  <ui-zetho-icon class="text-blue-11" />
                } @else {
                  <i [class]="status.icon + ' text-blue-11'" aria-hidden="true"></i>
                }
                {{ status.label }}
              }
            </p>
          </div>
          <button
            type="button"
            class="ui-ghost-btn shrink-0"
            data-size="icon"
            aria-label="Fechar registro"
            (click)="dismiss()"
          >
            <i class="ph ph-x" aria-hidden="true"></i>
          </button>
        </header>

        @if (session.statusSave === 'error') {
          <div
            role="alert"
            class="mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger"
          >
            Não foi possível salvar o status.
            <button type="button" class="ui-secondary-btn" (click)="store.retryStatus()">
              Tentar novamente
            </button>
          </div>
        }
        @if (session.entryState === 'error') {
          <div
            role="alert"
            class="mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger"
          >
            Não foi possível carregar seu registro.
            <button type="button" class="ui-secondary-btn" (click)="store.retryEntry()">
              Tentar novamente
            </button>
          </div>
        }

        @for (current of [session]; track current.id) {
          <ui-entry-log-form
            class="min-h-0 flex-1"
            variant="sheet"
            [game]="current.game"
            [entry]="current.entry"
            [entryLoading]="current.entryState === 'loading'"
            [statusPending]="current.statusSave !== 'idle'"
            (saved)="onSaved($event)"
            (dismissed)="dismiss()"
          />
        }
      }
    </dialog>
  `,
})
export class UiEntryLogSheet {
  readonly store = inject(EntryLogSheetStore);
  private readonly notification = inject(NotificationStore);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  /** Última sessão exibida: mantém o conteúdo durante a animação de saída. */
  readonly view = linkedSignal<EntryLogSession | null, EntryLogSession | null>({
    source: this.store.session,
    computation: (session, previous) => session ?? previous?.value ?? null,
  });
  readonly open = computed(() => !!this.store.session());
  readonly statusView = computed(() => {
    const status = this.view()?.entry?.status;
    return status ? STATUS_VIEW[status] : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(inject(EntryLogSheetHostRegistry).register());
    // A cada abertura, o foco vai para o título (lido por leitores de tela);
    // Tab segue para os campos. O uiSheet devolve o foco a quem abriu.
    let lastId: number | null = null;
    effect(() => {
      const id = this.store.session()?.id ?? null;
      if (id === null || id === lastId) return;
      lastId = id;
      afterNextRender(
        () => this.heading()?.nativeElement.focus({ preventScroll: true }),
        { injector: this.injector },
      );
    });
  }

  onOpenChange(open: boolean) {
    if (!open) this.store.close();
  }

  dismiss() {
    this.store.close();
  }

  onSaved(saved: EntryLogSaved) {
    this.store.recordSaved(saved);
    this.notification.show({ message: 'Registro salvo.', type: 'success' });
    this.store.close();
  }
}
