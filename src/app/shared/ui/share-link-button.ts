import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';

type ShareState = 'idle' | 'copied' | 'manual';

/**
 * Compartilha um link: usa o compartilhamento nativo quando o navegador
 * oferece e, sem ele, copia o link. Se nem a cópia for permitida, mostra o
 * link selecionado para a pessoa copiar. Só age em resposta a clique, então
 * é seguro no SSR.
 */
@Component({
  selector: 'ui-share-link-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex flex-col items-start gap-2' },
  template: `
    <button
      type="button"
      class="ui-secondary-btn"
      data-size="sm"
      (click)="share()"
    >
      <i
        class="ph"
        [class.ph-share-network]="state() !== 'copied'"
        [class.ph-check]="state() === 'copied'"
        aria-hidden="true"
      ></i>
      {{ state() === 'copied' ? 'Link copiado' : label() }}
    </button>
    <span class="sr-only" aria-live="polite">
      @if (state() === 'copied') {
        Link copiado para a área de transferência.
      }
    </span>
    @if (state() === 'manual') {
      <label class="flex w-full max-w-md flex-col gap-1 text-xs text-gray-11">
        Copie o link:
        <input
          #manualField
          type="text"
          readonly
          class="w-full border border-line-strong bg-transparent px-3 py-2 text-sm text-gray-12 outline-none focus:ring-2 focus:ring-focus-ring"
          [value]="url()"
          (focus)="$any($event.target).select()"
        />
      </label>
    }
  `,
})
export class UiShareLinkButton {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  /** URL absoluta a compartilhar. */
  readonly url = input.required<string>();
  readonly title = input<string>('');
  readonly text = input<string | null>(null);
  readonly label = input('Compartilhar');

  readonly state = signal<ShareState>('idle');
  private readonly manualField =
    viewChild<ElementRef<HTMLInputElement>>('manualField');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearTimer());
  }

  async share() {
    const navigator = this.document.defaultView?.navigator;
    if (!navigator) return;

    const data: ShareData = {
      url: this.url(),
      ...(this.title() ? { title: this.title() } : {}),
      ...(this.text() ? { text: this.text()! } : {}),
    };
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        // Fechar a janela de compartilhamento não é erro.
        if ((error as { name?: string })?.name === 'AbortError') return;
      }
    }

    try {
      if (!navigator.clipboard?.writeText) throw new Error('sem clipboard');
      await navigator.clipboard.writeText(this.url());
      this.state.set('copied');
      this.clearTimer();
      this.resetTimer = setTimeout(() => this.state.set('idle'), 2500);
    } catch {
      this.state.set('manual');
      afterNextRender(
        () => {
          const field = this.manualField()?.nativeElement;
          field?.focus();
          field?.select();
        },
        { injector: this.injector },
      );
    }
  }

  private clearTimer() {
    if (this.resetTimer) clearTimeout(this.resetTimer);
    this.resetTimer = null;
  }
}
