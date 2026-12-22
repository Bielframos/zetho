import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Limites de tamanho do fórum, em caracteres visíveis (texto sem marcação).
 * Devem acompanhar `MAX_FORUM_*_CONTENT_LENGTH` em `zetho-api/src/modules/social/forum.utils.ts`.
 */
export const FORUM_MIN_CONTENT_LENGTH = 3;
export const FORUM_POST_MAX_LENGTH = 8000;
export const FORUM_REPLY_MAX_LENGTH = 2000;
/** Tamanho da coluna que guarda o HTML de publicações e respostas. */
export const FORUM_CONTENT_STORAGE_MAX_LENGTH = 8000;

const BLOCK_BOUNDARY = /<br\b[^>]*>|<\/(?:p|div|li|h[1-6]|blockquote|pre)>/gi;
const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Texto visível de um HTML do editor, contado como a API conta. */
export function forumPlainText(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(BLOCK_BOUNDARY, '$& ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ForumContentCheck {
  length: number;
  max: number;
  tooShort: boolean;
  tooLong: boolean;
  /** O texto cabe no limite, mas a formatação passa do espaço salvo. */
  markupTooLong: boolean;
  valid: boolean;
}

export function checkForumContent(
  html: string | null | undefined,
  max: number,
): ForumContentCheck {
  const length = forumPlainText(html).length;
  const tooShort = length < FORUM_MIN_CONTENT_LENGTH;
  const tooLong = length > max;
  const markupTooLong =
    !tooLong && (html?.trim().length ?? 0) > FORUM_CONTENT_STORAGE_MAX_LENGTH;
  return {
    length,
    max,
    tooShort,
    tooLong,
    markupTooLong,
    valid: !tooShort && !tooLong && !markupTooLong,
  };
}

/** Contador de caracteres do fórum: avisa ao se aproximar do limite e explica o bloqueio. */
@Component({
  selector: 'app-forum-length-counter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (compact() && check().length && check().tooShort) {
      <span role="status">Mínimo de {{ minimum }} caracteres</span>
    } @else if (!compact() || nearLimit() || check().tooLong || check().markupTooLong) {
    <span class="flex min-w-0 flex-col">
      <span
        class="tabular-nums"
        [class.text-danger]="check().tooLong || check().markupTooLong"
        [class.text-warning]="nearLimit()"
        [class.text-success]="check().valid && !nearLimit()"
      >
        {{ format(check().length) }}/{{ format(check().max) }}
        <span class="sr-only">caracteres</span>
      </span>
      <span class="text-danger" aria-live="polite">
        @if (check().tooLong) {
          Remova {{ format(check().length - check().max) }} caracteres para enviar.
        } @else if (check().markupTooLong) {
          A formatação ocupa espaço demais. Reduza o texto ou a formatação.
        }
      </span>
    </span>
    }
  `,
})
export class ForumLengthCounter {
  readonly compact = input(false);
  readonly minimum = FORUM_MIN_CONTENT_LENGTH;
  readonly check = input.required<ForumContentCheck>();

  readonly nearLimit = computed(() => {
    const { length, max, tooLong, markupTooLong } = this.check();
    return !tooLong && !markupTooLong && length >= Math.floor(max * 0.9);
  });

  format(value: number): string {
    return value.toLocaleString('pt-BR');
  }
}
