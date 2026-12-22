import { DOCUMENT, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  contentChild,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  NgZone,
  output,
  PLATFORM_ID,
  signal,
  TemplateRef,
} from '@angular/core';
import { UiLoading } from '../loading';
import type { RichTextEditorComponent } from '../rich-text-editor/rich-text-editor';

// O painel existe só durante a edição mobile. A própria vista remove os
// listeners quando fecha ou muda para o layout de desktop.
@Directive({ selector: 'dialog[composerPanel]' })
class ComposerPanel {
  constructor() {
    const dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const zone = inject(NgZone);
    afterNextRender(() => {
      const win = dialog.ownerDocument.defaultView!;
      const viewport = win.visualViewport;
      const update = () => {
        const height = viewport?.height ?? win.innerHeight;
        const bottom = win.innerHeight - height - (viewport?.offsetTop ?? 0);
        dialog.style.setProperty('--visible-height', height + 'px');
        dialog.style.setProperty('--keyboard', Math.max(0, bottom) + 'px');
      };
      zone.runOutsideAngular(() => {
        update();
        viewport?.addEventListener('resize', update);
        viewport?.addEventListener('scroll', update);
        win.addEventListener('resize', update);
      });
      const trigger = win.document.activeElement;
      const field = dialog.querySelector<HTMLElement>(
        '[data-initial-focus], textarea, [contenteditable=true]',
      );
      if (field) field.autofocus = true;
      dialog.showModal();
      field?.focus({ preventScroll: true });

      destroyRef.onDestroy(() => {
        viewport?.removeEventListener('resize', update);
        viewport?.removeEventListener('scroll', update);
        win.removeEventListener('resize', update);
        dialog.close();
        if (trigger instanceof HTMLElement && trigger.isConnected) {
          trigger.focus({ preventScroll: true });
        }
      });
    });
  }
}

@Component({
  selector: 'ui-text-composer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, UiLoading, ComposerPanel],
  templateUrl: './text-composer.html',
  styleUrl: './text-composer.css',
})
export class UiTextComposer {
  readonly label = input.required<string>();
  readonly subject = input<string | null>();
  readonly action = input.required<string>();
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly error = input('');
  // Sem gatilho próprio, o formulário já foi aberto por uma ação da página.
  readonly trigger = input('');
  readonly draft = input(false);
  readonly send = output<Event>();
  readonly cancel = output<void>();

  readonly mobile = signal(false);
  readonly opened = signal(false);
  readonly expanded = signal(false);
  readonly body = contentChild.required(TemplateRef);
  readonly editor = contentChild<RichTextEditorComponent>('editor');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const win = inject(DOCUMENT).defaultView!;
    const media = win.matchMedia(
      '(max-width: 767px), (max-width: 1023px) and (pointer: coarse)',
    );
    const sync = () => this.mobile.set(media.matches);
    sync();
    media.addEventListener('change', sync);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', sync),
    );
  }

  focusField(event: MouseEvent) {
    if (this.mobile() && event.target === event.currentTarget) {
      this.editor()?.editor?.view.focus();
    }
  }

  onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    // O ProseMirror consome Escape e impede o cancelamento nativo do dialog.
    event.stopPropagation();
    if (event.isComposing) return;
    event.preventDefault();
    this.dismiss();
  }

  onBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget) this.dismiss();
  }

  dismiss() {
    if (this.busy()) return;
    this.close();
    this.cancel.emit();
  }

  close() {
    this.opened.set(false);
    this.expanded.set(false);
  }

  submit(event: Event) {
    event.preventDefault();
    if (!this.disabled() && !this.busy()) this.send.emit(event);
  }
}
