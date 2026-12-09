import {
  afterNextRender,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { PwaInstallStore } from './pwa-install.store';
import { PwaShortcuts } from './pwa-shortcuts';
import { PwaUpdateStore } from './pwa-update.store';
import { PushDeviceStore } from '../notifications/push/push-device.store';

/**
 * Avisos do app instalável: nova versão disponível e convite para instalar.
 * Um aviso por vez (atualização tem prioridade); nenhum rouba o foco.
 */
@Component({
  selector: 'app-pwa-prompts',
  standalone: true,
  template: `
    @if (updateVisible()) {
      <section
        [class]="promptClass()"
        role="status"
        aria-live="polite"
        aria-labelledby="pwa-update-title"
      >
        <div
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-6 text-blue-11"
          aria-hidden="true"
        >
          <i class="ph ph-arrows-clockwise"></i>
        </div>
        <div class="min-w-0 flex-1">
          <h2 id="pwa-update-title" class="text-sm font-medium text-gray-12">
            {{
              updates.state() === 'broken'
                ? 'O Zetho precisa recarregar'
                : 'Nova versão do Zetho'
            }}
          </h2>
          <p class="mt-0.5 text-xs leading-5 text-gray-11">
            {{
              updates.state() === 'broken'
                ? 'Recarregue a página para continuar usando o app.'
                : 'Recarregue quando quiser para usar a versão mais recente.'
            }}
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="ui-primary-btn"
              data-size="sm"
              [disabled]="updates.reloading()"
              (click)="updates.reload()"
            >
              Recarregar
            </button>
            @if (updates.state() === 'ready') {
              <button
                type="button"
                class="ui-ghost-btn"
                data-size="sm"
                (click)="updates.postpone()"
              >
                Agora não
              </button>
            }
          </div>
        </div>
      </section>
    } @else if (install.canShowInvite()) {
      <section
        [class]="promptClass()"
        role="status"
        aria-live="polite"
        aria-labelledby="pwa-install-title"
      >
        <img
          src="/icons/zetho-icon-192x192.png"
          alt=""
          class="h-9 w-9 shrink-0 rounded-lg"
        />
        <div class="min-w-0 flex-1">
          <h2 id="pwa-install-title" class="text-sm font-medium text-gray-12">
            Instale o Zetho
          </h2>
          <p class="mt-0.5 text-xs leading-5 text-gray-11">
            Abra direto da tela inicial, com atalhos para buscar, registrar e
            ver suas Jogatinas.
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="ui-primary-btn"
              data-size="sm"
              [disabled]="install.installing()"
              (click)="install.install()"
            >
              Instalar
            </button>
            <button
              type="button"
              class="ui-ghost-btn"
              data-size="sm"
              (click)="install.dismiss()"
            >
              Agora não
            </button>
          </div>
        </div>
        <button
          type="button"
          class="ui-ghost-btn shrink-0 text-gray-10"
          data-size="icon"
          aria-label="Dispensar convite para instalar"
          (click)="install.dismiss()"
        >
          <i class="ph ph-x"></i>
        </button>
      </section>
    }
  `,
})
export class PwaPromptsComponent {
  readonly install = inject(PwaInstallStore);
  readonly updates = inject(PwaUpdateStore);
  private readonly shortcuts = inject(PwaShortcuts);
  // Global: acompanha login/saída para não deixar push da conta anterior.
  private readonly push = inject(PushDeviceStore);

  /** Sobe o aviso acima da barra inferior fixa do shell no mobile. */
  readonly aboveBottomNav = input(false);

  readonly promptClass = computed(
    () =>
      'fixed inset-x-4 z-[45] flex items-start gap-3 rounded-lg border border-gray-6 bg-gray-1/95 p-4 shadow-lg backdrop-blur-lg lg:right-auto lg:bottom-4 lg:w-[22rem] ' +
      (this.aboveBottomNav()
        ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
        : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'),
  );

  readonly updateVisible = computed(
    () =>
      this.updates.state() === 'broken' ||
      (this.updates.state() === 'ready' && !this.updates.postponedByUser()),
  );

  constructor() {
    afterNextRender(() => {
      this.updates.init();
      this.install.init();
      this.shortcuts.init();
      this.push.init();
    });
  }
}
