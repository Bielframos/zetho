import { Component, input } from '@angular/core';

/**
 * Ícone de cada status da biblioteca: única fonte, usada no seletor de status
 * do jogo e na barra da biblioteca do perfil. `wishlist` só existe no perfil.
 */
@Component({
  selector: 'ui-status-icon',
  standalone: true,
  host: { class: 'inline-flex shrink-0 items-center justify-center' },
  template: `
    @switch (status()) {
      @case ('completed') {
        <svg
        [attr.width]="size() ?? 22"
          [attr.height]="size() ?? 22"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
              >
        <path
          d="M14.7695 1.84668H18.4619V3.69238H20.3076V5.53809H22.1543V9.23047H24V14.7695H22.1543V18.4619H20.3076V20.3076H18.4619V22.1543H14.7695V24H9.23047V22.1543H5.53809V20.3076H3.69238V18.4619H1.8457V14.7695H0V9.23047H1.8457V5.53809H3.69238V3.69238H5.53809V1.84668H9.23047V0H14.7695V1.84668ZM5.53809 4.61523V8.30762H12.9229V10.1543H11.0771V12H9.23047V13.8457H7.38477V15.6924H5.53809V19.3848H18.4619V15.6924H12.9229V13.8457H14.7695V12H16.6152V10.1543H18.4619V4.61523H5.53809Z"
          fill="currentcolor"
        />
              </svg>
      }
      @case ('backlog') {
        <i class="ph-fill ph-books" [style.font-size.px]="size()" aria-hidden="true"></i>
      }
      @case ('playing') {
        <i class="ph-fill ph-game-controller" [style.font-size.px]="size()" aria-hidden="true"></i>
      }
      @case ('dropped') {
        <i class="ph-fill ph-x-circle" [style.font-size.px]="size()" aria-hidden="true"></i>
      }
      @case ('wishlist') {
        <i class="ph-fill ph-shopping-bag" [style.font-size.px]="size()" aria-hidden="true"></i>
      }
    }
  `,
})
export class UiStatusIcon {
  readonly status = input.required<string>();
  /** Em pixels; sem valor, o ícone herda o tamanho do texto (o SVG usa 22). */
  readonly size = input<number | null>(null);
}
