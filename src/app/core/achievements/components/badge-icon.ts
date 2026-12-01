import { Component, computed, input, signal } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { BADGE_ICONS } from '../achievements.types';

/** Ícone de uma insígnia. Bloqueada aparece apagada; Fundador usa a arte oficial. */
@Component({
  selector: 'ui-badge-icon',
  standalone: true,
  host: { class: 'inline-flex shrink-0' },
  template: `
    <span
      class="flex items-center justify-center rounded-full border"
      [class]="sizeClass()"
      [class.border-blue-7]="unlocked()"
      [class.bg-blue-3]="unlocked()"
      [class.text-blue-11]="unlocked()"
      [class.border-gray-6]="!unlocked()"
      [class.bg-gray-2]="!unlocked()"
      [class.text-gray-10]="!unlocked()"
      aria-hidden="true"
    >
      @if (badgeId() === 'founder' && !imageFailed()) {
        <img
          [src]="founderImageUrl"
          alt=""
          class="h-[70%] w-[70%] object-contain"
          [class.grayscale]="!unlocked()"
          loading="lazy"
          (error)="imageFailed.set(true)"
        />
      } @else {
        <i
          [class]="(unlocked() ? 'ph-fill ' : 'ph ') + icon()"
          [class.text-[22px]]="size() === 'lg'"
          [class.text-[16px]]="size() === 'sm'"
        ></i>
      }
    </span>
  `,
})
export class UiBadgeIcon {
  readonly badgeId = input.required<string>();
  readonly unlocked = input(true);
  readonly size = input<'sm' | 'lg'>('lg');
  readonly imageFailed = signal(false);
  readonly founderImageUrl = new URL(
    'achievements/founder-badge/image',
    environment.zethoApiEndpoint,
  ).toString();
  readonly icon = computed(() =>
    this.badgeId() === 'founder'
      ? 'ph-seal-check'
      : (BADGE_ICONS[this.badgeId()] ?? 'ph-medal'),
  );
  readonly sizeClass = computed(() =>
    this.size() === 'lg' ? 'h-11 w-11' : 'h-7 w-7',
  );
}
