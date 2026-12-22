import {
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  ViewEncapsulation,
  viewChild,
  signal,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Editor } from '@tiptap/core';
import { InlineMention } from './mention';
import { MentionPicker, MentionSearch } from './mention-picker';
import StarterKit from '@tiptap/starter-kit';
import { TiptapEditorDirective } from 'ngx-tiptap';

@Component({
  selector: 'app-rich-text-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, TiptapEditorDirective, MentionPicker],
  encapsulation: ViewEncapsulation.None,
  templateUrl: './rich-text-editor.html',
  styles: `
    .tiptap-editor-container {
      border: 1px solid var(--color-gray-6);
      background-color: var(--color-gray-2);

      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .tiptap-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 8px;
      background-color: var(--color-gray-3);
      border-bottom: 1px solid var(--color-gray-6);
    }

    .tiptap-toolbar button {
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      color: var(--color-gray-11);
      transition: all 0.2s;
      cursor: pointer;
    }

    .tiptap-toolbar button:hover {
      background-color: var(--color-gray-4);
      color: var(--color-gray-12);
    }

    .tiptap-toolbar button.active {
      background-color: var(--color-blue-9);
      color: white;
    }

    .tiptap-placeholder {
      position: absolute;
      top: 12px;
      left: 16px;
      right: 16px;
      margin: 0;
      color: var(--color-gray-10);
      line-height: 1.6;
      pointer-events: none;
      user-select: none;
    }

    .tiptap-content {
      display: block;
      padding: 12px 16px;
      min-height: 150px;
      max-height: 400px;
      overflow-y: auto;
      outline: none;
    }

    .tiptap-compact {
      border: 0;
      background: transparent;
      overflow: visible;
    }

    .tiptap-compact .tiptap-toolbar {
      position: sticky;
      top: 0;
      z-index: 1;
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior: contain;
      padding: 0;
      background: var(--color-gray-2);
    }

    .tiptap-compact .tiptap-toolbar button {
      flex: 0 0 40px;
      height: 44px;
    }

    .tiptap-compact .tiptap-placeholder {
      inset: 4px 0 auto;
      color: var(--color-gray-11);
    }

    .tiptap-compact .tiptap-content,
    .tiptap-compact .tiptap-content .ProseMirror {
      min-height: 44px;
      max-height: none;
      padding: 0;
      overflow: visible;
      font-size: 16px;
    }

    .tiptap-compact .tiptap-content {
      padding-top: 4px;
    }

    .tiptap-compact .tiptap-content p:last-child {
      margin-bottom: 0;
    }

    /* Estilização interna do Tiptap */
    .tiptap-content .ProseMirror {
      outline: none;
      min-height: 150px;
    }

    .tiptap-content p {
      margin-bottom: 8px;
      line-height: 1.6;
    }

    .tiptap-content strong {
      font-weight: 600;
      color: var(--color-gray-12);
    }

    .tiptap-content em {
      font-style: italic;
    }

    .tiptap-content s {
      text-decoration: line-through;
    }

    .tiptap-content ul {
      list-style-type: disc;
      padding-left: 20px;
      margin-bottom: 12px;
    }

    .tiptap-content ol {
      list-style-type: decimal;
      padding-left: 20px;
      margin-bottom: 12px;
    }

    .tiptap-content blockquote {
      border-left: 4px solid var(--color-blue-9);
      padding-left: 12px;
      color: var(--color-gray-10);
      font-style: italic;
      margin: 12px 0;
    }

    .mention-draft {
      display: inline-flex;
      align-items: baseline;
      gap: 2px;
      vertical-align: baseline;
      max-width: 100%;
      padding: 0 7px;
      border-radius: 8px;
      color: var(--color-blue-11);
      background: var(--color-blue-3);
      box-shadow: inset 0 0 0 1px var(--color-blue-8);
    }

    .mention-draft input {
      field-sizing: content;
      min-width: 4ch;
      max-width: min(25ch, 55vw);
    }

    .tiptap-content h1 {
      font-size: 1.5rem;
      font-weight: 700;
      color: var(--color-blue-12);
      margin-top: 16px;
      margin-bottom: 8px;
    }

    .tiptap-content h2 {
      font-size: 1.25rem;
      font-weight: 600;
      color: var(--color-blue-12);
      margin-top: 16px;
      margin-bottom: 8px;
    }

    .tiptap-content h3 {
      font-size: 1.125rem;
      font-weight: 600;
      color: var(--color-blue-12);
      margin-top: 16px;
      margin-bottom: 8px;
    }
  `,
})
export class RichTextEditorComponent implements OnInit, OnChanges, OnDestroy {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  @Input() compact = false;
  readonly formatting = signal(false);

  toggleFormatting() {
    this.formatting.update((open) => !open);
    this.editor?.view.focus();
  }

  @Input() mentionSearch?: MentionSearch;
  readonly picker = viewChild(MentionPicker);
  @Input() content: string = '';
  @Input() placeholder: string = 'Escreva sua crítica aqui...';
  @Output() contentChange = new EventEmitter<string>();

  editor?: Editor;

  ngOnInit(): void {
    if (!this.isBrowser) return;

    this.editor = new Editor({
      extensions: this.mentionSearch
        ? [
            InlineMention,
            StarterKit.configure({ link: { openOnClick: false } }),
          ]
        : [StarterKit],
      content: this.content,
      editorProps: {
        decorations: (state) => this.picker()?.decorations(state.doc) ?? null,
        handleTextInput: (view, from, to, text) => {
          if (
            text !== '@' ||
            !this.mentionSearch ||
            from !== to ||
            view.composing
          )
            return false;
          const pos = view.state.doc.resolve(from);
          const before = pos.parent.textBetween(0, pos.parentOffset);
          if (pos.parent.type.spec.code || (before && !/[\s([{]$/.test(before)))
            return false;
          this.openMentions();
          return true;
        },
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          ...(this.placeholder ? { 'aria-label': this.placeholder } : {}),
        },
      },
      onFocus: () => this.picker()?.preload(),
      onUpdate: ({ editor }) => {
        this.contentChange.emit(editor.getHTML());
      },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['content'] && this.editor) {
      const newVal = changes['content'].currentValue || '';
      if (this.editor.getHTML() !== newVal) {
        this.picker()?.close();
        this.editor.commands.setContent(newVal, { emitUpdate: false });
      }
    }
  }

  openMentions() {
    this.picker()?.open();
  }

  toggleBold() {
    this.editor?.chain().focus().toggleBold().run();
  }

  toggleItalic() {
    this.editor?.chain().focus().toggleItalic().run();
  }

  toggleStrike() {
    this.editor?.chain().focus().toggleStrike().run();
  }

  toggleBulletList() {
    this.editor?.chain().focus().toggleBulletList().run();
  }

  toggleOrderedList() {
    this.editor?.chain().focus().toggleOrderedList().run();
  }

  toggleBlockquote() {
    this.editor?.chain().focus().toggleBlockquote().run();
  }

  toggleHeading(level: 1 | 2 | 3) {
    this.editor?.chain().focus().toggleHeading({ level }).run();
  }

  undo() {
    this.editor?.chain().focus().undo().run();
  }

  redo() {
    this.editor?.chain().focus().redo().run();
  }

  ngOnDestroy(): void {
    if (this.editor) {
      this.picker()?.close();
      this.editor.destroy();
    }
  }
}
