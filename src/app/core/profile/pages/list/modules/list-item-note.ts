import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { UiLoading } from '../../../../../shared/ui/loading';
import {
  ListController,
  ZereiListItemRowExpanded,
} from '../../../../lists/list.controller';

/** Acompanha `LIST_ITEM_NOTE_MAX_LENGTH` da API e o tamanho de `list_items.note`. */
export const LIST_ITEM_NOTE_MAX_LENGTH = 280;

/**
 * Nota pessoal por item numa lista pessoal: exibida para todos, editável pelo
 * dono. Texto puro, sempre interpolado. Não é usada em listas do sistema, que
 * mostram a justificativa editorial.
 */
@Component({
  selector: 'app-list-item-note',
  standalone: true,
  imports: [UiLoading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (editing()) {
      <form class="flex flex-col gap-2" (submit)="save($event)">
        <label class="sr-only" [attr.for]="fieldId()">
          Nota sobre {{ item().game.name }}
        </label>
        <textarea
          #field
          [id]="fieldId()"
          rows="3"
          [attr.maxlength]="maxLength"
          [attr.aria-describedby]="fieldId() + '-hint'"
          [attr.aria-invalid]="error() ? true : null"
          placeholder="Por que este jogo está aqui?"
          class="w-full resize-y border border-line-strong bg-transparent px-3 py-2 text-sm text-gray-12 outline-none placeholder:text-gray-10 focus:ring-2 focus:ring-focus-ring"
          [value]="draft()"
          (input)="draft.set($any($event.target).value)"
          (keydown.escape)="cancel()"
          [disabled]="saving()"
        ></textarea>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span
            [id]="fieldId() + '-hint'"
            class="tabular-nums"
            [class.text-gray-10]="!nearLimit()"
            [class.text-warning]="nearLimit()"
          >
            {{ length() }}/{{ maxLength }}
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="ui-ghost-btn"
              data-size="sm"
              [disabled]="saving()"
              (click)="cancel()"
            >
              Cancelar
            </button>
            <button
              type="submit"
              class="ui-primary-btn"
              data-size="sm"
              [disabled]="saving() || !changed()"
            >
              @if (saving()) {
                <ui-loading [inline]="true" size="sm"></ui-loading>
              }
              Salvar nota
            </button>
          </div>
        </div>
        @if (error()) {
          <p class="text-sm text-danger" role="alert">{{ error() }}</p>
        }
      </form>
    } @else {
      @if (item().note) {
        <p
          class="whitespace-pre-line text-sm font-light leading-6 text-gray-11 wrap-anywhere"
        >
          {{ item().note }}
        </p>
      }
      @if (editable()) {
        <button
          #toggle
          type="button"
          class="flex w-fit cursor-pointer items-center gap-1 rounded text-sm text-gray-11 hover:text-gray-12 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          [attr.aria-label]="
            (item().note ? 'Editar nota sobre ' : 'Adicionar nota sobre ') +
            item().game.name
          "
          (click)="startEditing()"
        >
          <i class="ph ph-note-pencil" aria-hidden="true"></i>
          {{ item().note ? 'Editar nota' : 'Adicionar nota' }}
        </button>
      }
    }
  `,
})
export class ListItemNote {
  private readonly controller = inject(ListController);
  private readonly injector = inject(Injector);

  readonly item = input.required<ZereiListItemRowExpanded>();
  readonly editable = input(false);

  readonly maxLength = LIST_ITEM_NOTE_MAX_LENGTH;
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly draft = signal('');
  readonly error = signal<string | null>(null);

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');

  readonly fieldId = computed(() => `list-item-note-${this.item().$id}`);
  readonly length = computed(() => this.draft().length);
  readonly nearLimit = computed(
    () => this.length() >= Math.floor(this.maxLength * 0.9),
  );
  readonly changed = computed(
    () => this.draft().trim() !== (this.item().note ?? '').trim(),
  );

  startEditing() {
    this.draft.set(this.item().note ?? '');
    this.error.set(null);
    this.editing.set(true);
    this.focusAfterRender(() => this.field());
  }

  cancel() {
    if (this.saving()) return;
    this.finishEditing();
  }

  async save(event: Event) {
    event.preventDefault();
    if (this.saving() || !this.changed()) return;
    const note = this.draft().trim() || null;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.controller.updateItemNote(this.item(), note);
      this.saving.set(false);
      this.finishEditing();
    } catch (error) {
      // O texto continua no campo para a pessoa tentar de novo.
      this.saving.set(false);
      this.error.set(describeNoteError(error));
      this.focusAfterRender(() => this.field());
    }
  }

  private finishEditing() {
    this.editing.set(false);
    this.error.set(null);
    this.focusAfterRender(() => this.toggle());
  }

  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined) {
    afterNextRender(() => target()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}

/** Mensagem da API para erros de validação; texto genérico para o resto. */
function describeNoteError(error: unknown): string {
  if ((error as { status?: number } | null)?.status === 400) {
    try {
      const body = JSON.parse((error as Error).message);
      if (typeof body?.message === 'string') return body.message;
    } catch {
      /* corpo não é JSON */
    }
  }
  return 'Não foi possível salvar a nota. Tente novamente.';
}
