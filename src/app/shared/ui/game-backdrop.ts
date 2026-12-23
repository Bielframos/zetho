import { Component, input } from '@angular/core';

@Component({
  selector: 'ui-game-backdrop',
  host: { class: 'contents' },
  template: `
    <div
      class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] overflow-hidden md:h-[560px]"
      aria-hidden="true"
      animate.enter="enter-animation"
    >
      <div
        class="absolute inset-0 bg-cover bg-top opacity-[0.32]"
        [style.background-image]="'url(' + url() + ')'"
        style="
          mask-image: linear-gradient(to bottom, black 0%, transparent 78%);
          -webkit-mask-image: linear-gradient(to bottom, black 0%, transparent 78%);
        "
      ></div>
    </div>
  `,
})
export class UiGameBackdrop {
  readonly url = input.required<string>();
}
