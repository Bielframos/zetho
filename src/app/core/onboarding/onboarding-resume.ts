import {
  afterNextRender,
  Component,
  computed,
  effect,
  untracked,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../auth/auth.store';
import { OnboardingProgressStore } from './onboarding-progress.store';

@Component({
  selector: 'app-onboarding-resume',
  imports: [RouterLink],
  host: { '(window:focus)': 'refresh()', '(window:online)': 'refresh()' },
  template: `
    @if (hasProgress()) {
      <aside
        class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-6 px-4 py-4"
        aria-label="Primeiros passos"
      >
        <div>
          <p class="text-sm text-gray-12">Continue montando sua estante</p>
          <p class="mt-1 text-xs text-gray-11">
            Retome os primeiros passos de onde parou.
          </p>
        </div>
        <a routerLink="/comecar" class="ui-secondary-btn"
          >Continuar configuração</a
        >
      </aside>
    }
  `,
})
export class OnboardingResume {
  private auth = inject(AuthStore);
  private rendered = signal(false);
  private progress = inject(OnboardingProgressStore);
  readonly hasProgress = computed(() => {
    const owner = this.auth.profile()?.fingerprint;
    return !!(this.rendered() && owner && this.progress.draft(owner));
  });

  constructor() {
    afterNextRender(() => this.rendered.set(true));
    effect(() => {
      if (!this.rendered()) return;
      const owner = this.auth.profile()?.fingerprint;
      this.auth.user();
      if (owner) untracked(() => void this.progress.refresh(owner));
    });
  }

  refresh() {
    const owner = this.auth.profile()?.fingerprint;
    if (owner) void this.progress.refresh(owner);
  }
}
