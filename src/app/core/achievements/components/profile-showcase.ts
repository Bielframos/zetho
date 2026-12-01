import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { BadgeShowcaseStore } from '../achievements.service';
import { UiBadgeIcon } from './badge-icon';

/**
 * Vitrine discreta de até quatro insígnias no cartão do perfil: só os ícones,
 * em grade de 4 colunas. O nome fica na dica e no texto para leitor de tela; a
 * edição é feita na aba Conquistas. Sem insígnias, nada é exibido.
 */
@Component({
  selector: 'ui-profile-showcase',
  standalone: true,
  imports: [UiBadgeIcon],
  host: { class: 'block' },
  template: `
    @if (items(); as badges) {
      @if (badges.length > 0) {
        <section class="profile-theme-divider border-t border-gray-6 px-4 py-3">
          <ul
            class="grid grid-cols-4 justify-items-center gap-2"
            aria-label="Vitrine de insígnias"
          >
            @for (badge of badges; track badge.id) {
              <li [title]="badge.description || badge.name">
                <ui-badge-icon [badgeId]="badge.id" />
                <span class="sr-only">{{ badge.name }}</span>
              </li>
            }
          </ul>
        </section>
      }
    }
  `,
})
export class UiProfileShowcase {
  readonly profileId = input<string | null | undefined>();
  private readonly store = inject(BadgeShowcaseStore);

  readonly items = computed(() => this.store.items(this.profileId()));

  constructor() {
    effect(() => {
      const profileId = this.profileId();
      if (profileId) untracked(() => void this.store.load(profileId));
    });
  }
}
