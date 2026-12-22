import {
  Component,
  computed,
  ElementRef,
  effect,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/core';
import { UiLoading } from '../loading';

let nextPickerId = 0;
const INITIAL_RESULTS_TTL = 60_000;

const types = [
  { key: 'games', label: 'Jogos', placeholder: 'Buscar jogo…' },
  { key: 'lists', label: 'Listas', placeholder: 'Minha lista…' },
  {
    key: 'entries',
    label: 'Entradas',
    placeholder: 'Minha entrada…',
  },
  { key: 'diary', label: 'Diário', placeholder: 'Meu diário…' },
] as const;

type MentionType = (typeof types)[number]['key'];
export type MentionResult = { label: string; href: string; detail?: string };
export type MentionSearch = (
  type: MentionType,
  query: string,
) => Promise<MentionResult[]>;

@Component({
  selector: 'ui-mention-picker',
  imports: [UiLoading],
  templateUrl: './mention-picker.html',
})
export class MentionPicker {
  readonly search = input.required<MentionSearch>();
  readonly editor = input.required<Editor>();
  readonly badge = viewChild.required<ElementRef<HTMLElement>>('badge');
  readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  readonly types = types;
  readonly listId = 'mention-list-' + nextPickerId++;
  readonly typeIndex = signal(0);
  readonly query = signal('');
  readonly results = signal<MentionResult[]>([]);
  readonly selected = signal(0);
  readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly opened = signal(false);
  private position = 0;

  // O callback de busca muda com o perfil. Cada perfil recebe um cache novo.
  private readonly initialResults = computed(() => {
    const search = this.search();
    const cache = new Map<
      MentionType,
      { expires: number; results: Promise<MentionResult[]> }
    >();
    return (type: MentionType) => {
      const cached = cache.get(type);
      if (cached && cached.expires > Date.now()) return cached.results;

      const results = search(type, '');
      cache.set(type, { results, expires: Date.now() + INITIAL_RESULTS_TTL });
      results.catch(() => {
        if (cache.get(type)?.results === results) cache.delete(type);
      });
      return results;
    };
  });

  preload() {
    const initial = this.initialResults();
    for (const { key } of types) void initial(key);
  }

  constructor() {
    effect((cleanup) => {
      if (!this.opened()) return;
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const update = () => this.reposition();
      window.addEventListener('scroll', update, { ...options, capture: true });
      window.addEventListener('resize', update, options);
      window.visualViewport?.addEventListener('resize', update, options);
      window.visualViewport?.addEventListener('scroll', update, options);
      cleanup(() => controller.abort());
    });

    effect((cleanup) => {
      const search = this.search();
      const type = types[this.typeIndex()].key;
      const query = this.query().trim();
      this.results.set([]);
      this.selected.set(0);
      if (!this.opened()) {
        this.state.set('idle');
        return;
      }

      this.state.set('loading');
      let current = true;
      const load = async () => {
        try {
          const results = await (query
            ? search(type, query)
            : this.initialResults()(type));
          if (!current) return;
          this.results.set(results);
          this.state.set('ready');
        } catch {
          if (current) this.state.set('error');
        }
      };
      const timer = query ? setTimeout(load, 250) : undefined;
      if (!query) void load();
      cleanup(() => {
        current = false;
        clearTimeout(timer);
      });
    });
  }

  // A busca é uma decoração do editor e fica fora do HTML e do histórico.
  decorations(doc: ProseMirrorNode) {
    if (!this.opened() || this.position > doc.content.size) return null;
    return DecorationSet.create(doc, [
      Decoration.widget(this.position, this.badge().nativeElement, {
        key: this.listId,
        stopEvent: () => true,
        ignoreSelection: true,
      }),
    ]);
  }

  open() {
    this.preload();
    const editor = this.editor();
    this.position = editor.state.selection.from;
    this.typeIndex.set(0);
    this.query.set('');
    this.field().nativeElement.value = '';
    this.opened.set(true);
    editor.view.dispatch(editor.state.tr);
    this.panel().nativeElement.showPopover();
    this.field().nativeElement.focus({ preventScroll: true });
    this.reposition();
  }

  reposition() {
    if (!this.opened()) return;
    const panel = this.panel().nativeElement;
    const coords = this.badge().nativeElement.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const left = Math.min(
      coords.left,
      window.innerWidth - panel.offsetWidth - 8,
    );
    const above =
      bottom - coords.bottom < 280 && coords.top - top > bottom - coords.bottom;
    panel.style.left = Math.max(8, left) + 'px';
    panel.style.top = above
      ? 'auto'
      : Math.max(top + 8, coords.bottom + 6) + 'px';
    panel.style.bottom = above
      ? window.innerHeight - Math.min(bottom - 8, coords.top - 6) + 'px'
      : 'auto';
    const space = above
      ? Math.min(bottom, coords.top) - top
      : bottom - Math.max(top, coords.bottom);
    panel.style.maxHeight = Math.max(100, space - 14) + 'px';
  }

  close(focus = false) {
    if (!this.opened()) return;
    this.opened.set(false);
    this.panel().nativeElement.hidePopover();
    const editor = this.editor();
    if (editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr);
    if (focus) editor.commands.focus();
  }

  switchType(index: number) {
    this.typeIndex.set(index);
    this.field().nativeElement.focus({ preventScroll: true });
  }

  choose(result: MentionResult) {
    this.close();
    this.editor()
      .chain()
      .focus()
      .insertContent([
        {
          type: 'inlineMention',
          attrs: { label: result.label, href: result.href },
        },
        { type: 'text', text: ' ' },
      ])
      .run();
  }

  onKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    const count = this.results().length;
    switch (event.key) {
      case 'Tab':
        this.switchType(
          (this.typeIndex() + (event.shiftKey ? -1 : 1) + types.length) %
            types.length,
        );
        break;
      case 'ArrowDown':
      case 'ArrowUp':
        if (count) {
          const next =
            (this.selected() + (event.key === 'ArrowDown' ? 1 : -1) + count) %
            count;
          this.selected.set(next);
          this.panel()
            .nativeElement.querySelectorAll('[role=option]')
            [next]?.scrollIntoView({ block: 'nearest' });
        }
        break;
      case 'Enter': {
        const result = this.results()[this.selected()];
        if (result) this.choose(result);
        break;
      }
      case 'Backspace':
        if (this.query()) return;
        this.close(true);
        break;
      case 'Escape':
        this.close(true);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
}
