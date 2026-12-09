import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { appwrite } from '../../../../shared/infra/appwrite/appwrite.client';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiModal } from '../../../../shared/ui/modal/modal';
import { AuthStore } from '../../../auth/auth.store';
import { readApiError } from '../../../safety/api-error';
import { SafetyService } from '../../../safety/safety.service';
import {
  ModerationAction,
  ModerationQueueItem,
  REPORT_REASON_LABEL,
  REPORT_TARGET_LABEL,
  ReportStatus,
} from '../../../safety/safety.types';

type QueueStatus = 'open' | 'closed';

const DECISION_LABEL: Record<Exclude<ReportStatus, 'open'>, string> = {
  dismissed: 'Descartada',
  removed: 'Conteúdo removido',
  resolved: 'Resolvida',
};

/** Fila de denúncias agrupadas por item, com as três decisões possíveis. */
@Component({
  selector: 'app-admin-moderation-page',
  imports: [DatePipe, RouterLink, UiLoading, UiModal],
  template: `
    <section>
      <header class="border-b border-gray-6 p-4">
        <h2 class="text-xl md:text-2xl">Moderação</h2>
        <p class="text-gray-11">
          Denúncias agrupadas por conteúdo. Quem denunciou não aparece aqui; cada decisão registra quem decidiu e quando.
        </p>
      </header>

      <div class="flex gap-1 border-b border-gray-6 px-4" role="tablist" aria-label="Situação das denúncias">
        @for (tab of tabs; track tab.value) {
          <button
            type="button"
            role="tab"
            class="min-w-max border-b-2 px-4 py-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            [class.border-blue-9]="status() === tab.value"
            [class.text-gray-12]="status() === tab.value"
            [class.border-transparent]="status() !== tab.value"
            [class.text-gray-10]="status() !== tab.value"
            [attr.aria-selected]="status() === tab.value"
            (click)="status.set(tab.value)"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      @if (notice(); as message) {
        <div class="m-4 rounded-lg border border-success-line bg-success-bg p-3 text-sm text-success" role="status">
          {{ message }}
        </div>
      }
      @if (error(); as message) {
        <div class="m-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger" role="alert">
          <span>{{ message }}</span>
          @if (items().length === 0) {
            <button type="button" class="ui-secondary-btn" data-size="sm" (click)="reload()">Tentar novamente</button>
          }
        </div>
      }

      @if (loading() && items().length === 0) {
        <ui-loading fallback="Carregando denúncias…" />
      } @else if (!error() && items().length === 0) {
        <p class="p-4 text-gray-11">
          {{ status() === 'open' ? 'Nenhuma denúncia aberta.' : 'Nenhuma decisão registrada ainda.' }}
        </p>
      } @else {
        <ul class="flex flex-col divide-y divide-gray-6">
          @for (item of items(); track key(item)) {
            <li class="flex flex-col gap-3 p-4">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="rounded-full bg-gray-3 px-2 py-0.5 text-gray-11">{{ targetLabel[item.targetType] }}</span>
                <span class="rounded-full bg-blue-3 px-2 py-0.5 text-blue-11">
                  {{ item.reportCount }} {{ item.reportCount === 1 ? 'denúncia' : 'denúncias' }}
                </span>
                <span class="text-gray-10">
                  {{ item.firstReportedAt | date: 'dd/MM/yyyy HH:mm' }}
                  @if (item.lastReportedAt !== item.firstReportedAt) {
                    – {{ item.lastReportedAt | date: 'dd/MM/yyyy HH:mm' }}
                  }
                </span>
              </div>

              <div class="flex flex-col gap-2 border-l-2 border-gray-6 pl-3">
                @if (item.content.author; as author) {
                  <a [routerLink]="['/player', author.gamertag]" class="flex w-fit items-center gap-2 text-sm text-gray-12 hover:underline">
                    <img [src]="avatar(author)" alt="" class="h-6 w-6 rounded-full object-cover" />
                    &#64;{{ author.gamertag }}
                  </a>
                }
                @if (item.content.exists) {
                  @if (item.content.title) {
                    <p class="font-medium text-gray-12">{{ item.content.title }}</p>
                  }
                  @if (item.content.excerpt) {
                    <p class="whitespace-pre-wrap break-words text-sm text-gray-11">{{ item.content.excerpt }}</p>
                  }
                  @if (!item.content.publiclyVisible) {
                    <p class="text-xs text-gray-10">Hoje não está visível ao público.</p>
                  }
                  @if (item.content.url; as url) {
                    <a [href]="url" target="_blank" rel="noopener" class="w-fit text-sm text-blue-11 hover:underline">
                      Ver no contexto <i class="ph ph-arrow-square-out text-[14px]" aria-hidden="true"></i>
                    </a>
                  }
                } @else {
                  <p class="text-sm text-gray-10">O conteúdo não existe mais.</p>
                  @if (item.reportedExcerpt) {
                    <p class="break-words text-sm text-gray-11">Trecho denunciado: “{{ item.reportedExcerpt }}”</p>
                  }
                }
              </div>

              <div class="flex flex-wrap gap-1">
                @for (reason of item.reasons; track reason.reason) {
                  <span class="rounded-full bg-gray-3 px-2 py-0.5 text-xs text-gray-11">
                    {{ reasonLabel[reason.reason] }}@if (reason.count > 1) { × {{ reason.count }} }
                  </span>
                }
              </div>

              @if (item.notes.length) {
                <ul class="flex flex-col gap-1 text-sm text-gray-11">
                  @for (note of item.notes; track $index) {
                    <li class="break-words">“{{ note }}”</li>
                  }
                </ul>
              }

              @if (item.status === 'open') {
                <div class="flex flex-wrap gap-2">
                  <button type="button" class="ui-secondary-btn" data-size="sm" [disabled]="busy() === key(item)" (click)="decide(item, 'dismiss')">
                    Descartar
                  </button>
                  <button type="button" class="ui-secondary-btn" data-size="sm" [disabled]="busy() === key(item)" (click)="decide(item, 'resolve')">
                    Marcar como resolvida
                  </button>
                  <button type="button" class="ui-destructive-btn" data-size="sm" [disabled]="busy() === key(item)" (click)="confirming.set(item)">
                    {{ removeLabel(item) }}
                  </button>
                  @if (busy() === key(item)) {
                    <ui-loading [inline]="true" size="sm" />
                  }
                </div>
              } @else if (item.decision; as decision) {
                <p class="text-sm text-gray-11">
                  {{ decisionLabel[decision.status] }}
                  @if (decision.decidedBy) { por &#64;{{ decision.decidedBy.gamertag }} }
                  @if (decision.decidedAt) { em {{ decision.decidedAt | date: 'dd/MM/yyyy HH:mm' }} }
                </p>
              }
            </li>
          }
        </ul>

        @if (hasMore()) {
          <div class="flex justify-center border-t border-gray-6 p-4">
            <button type="button" class="ui-secondary-btn" [disabled]="loading()" (click)="loadMore()">
              @if (loading()) { <ui-loading [inline]="true" size="sm" /> }
              Carregar mais
            </button>
          </div>
        }
        @if (truncated()) {
          <p class="px-4 pb-4 text-xs text-gray-10">Mostrando as 500 denúncias mais recentes desta situação.</p>
        }
      }
    </section>

    @if (confirming(); as item) {
      <ui-modal
        [isOpen]="true"
        (isOpenChange)="$event || confirming.set(null)"
        [title]="removeLabel(item) + '?'"
        description="A remoção usa a mesma exclusão feita pelo autor e não pode ser desfeita."
        [actionLabel]="removeLabel(item)"
        [destructive]="true"
        [loading]="busy() === key(item)"
        (submit)="remove(item, $event)"
      >
        <p class="py-4 text-sm text-gray-11">
          @if (item.targetType === 'profile') {
            A bio e o avatar de &#64;{{ item.content.author?.gamertag }} serão apagados. O gamertag continua.
          } @else {
            O conteúdo sai do ar para todo mundo e as {{ item.reportCount }} denúncias ficam marcadas como “conteúdo removido”.
          }
        </p>
      </ui-modal>
    }
  `,
})
export class AdminModerationPage {
  private readonly safety = inject(SafetyService);
  private readonly auth = inject(AuthStore);

  protected readonly tabs: { value: QueueStatus; label: string }[] = [
    { value: 'open', label: 'Abertas' },
    { value: 'closed', label: 'Decididas' },
  ];
  protected readonly targetLabel = REPORT_TARGET_LABEL;
  protected readonly reasonLabel = REPORT_REASON_LABEL;
  protected readonly decisionLabel = DECISION_LABEL;

  protected readonly status = signal<QueueStatus>('open');
  protected readonly items = signal<ModerationQueueItem[]>([]);
  protected readonly page = signal(1);
  protected readonly hasMore = signal(false);
  protected readonly truncated = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal<string | null>(null);
  protected readonly confirming = signal<ModerationQueueItem | null>(null);
  private readonly generation = signal(0);

  constructor() {
    effect(() => {
      this.status();
      this.auth.user();
      untracked(() => void this.reload());
    });
  }

  protected key(item: ModerationQueueItem) {
    return `${item.targetType}:${item.targetId}`;
  }

  protected removeLabel(item: ModerationQueueItem) {
    return item.targetType === 'profile' ? 'Limpar bio e avatar' : 'Remover conteúdo';
  }

  protected avatar(author: { gamertag: string; avatarUrl: string | null }) {
    return (
      author.avatarUrl ||
      appwrite.avatars.getInitials({ name: author.gamertag, width: 48, height: 48, background: '3e63dd' })
    );
  }

  protected async reload() {
    this.generation.update((value) => value + 1);
    this.items.set([]);
    this.page.set(1);
    this.hasMore.set(false);
    this.error.set('');
    await this.fetch(1);
  }

  protected loadMore() {
    if (this.loading() || !this.hasMore()) return;
    void this.fetch(this.page() + 1);
  }

  private async fetch(page: number) {
    const generation = this.generation();
    const status = this.status();
    this.loading.set(true);
    try {
      const result = await this.safety.moderationQueue(status, page);
      if (generation !== this.generation()) return;
      this.items.update((items) => {
        const known = new Set(items.map((item) => this.key(item)));
        return [...items, ...result.items.filter((item) => !known.has(this.key(item)))];
      });
      this.page.set(result.page);
      this.hasMore.set(result.hasMore);
      this.truncated.set(result.truncated);
    } catch (error) {
      if (generation !== this.generation()) return;
      const { status: code } = readApiError(error);
      this.error.set(
        code === 403 ? 'Sua conta não tem acesso à moderação.' : 'Não foi possível carregar as denúncias.',
      );
    } finally {
      if (generation === this.generation()) this.loading.set(false);
    }
  }

  protected async remove(item: ModerationQueueItem, { close }: { close: () => void }) {
    await this.decide(item, 'remove');
    close();
  }

  protected async decide(item: ModerationQueueItem, action: ModerationAction): Promise<boolean> {
    const key = this.key(item);
    if (this.busy()) return false;
    this.busy.set(key);
    this.error.set('');
    this.notice.set('');
    try {
      await this.safety.decide({ targetType: item.targetType, targetId: item.targetId, action });
      this.items.update((items) => items.filter((current) => this.key(current) !== key));
      this.notice.set(
        action === 'remove'
          ? 'Conteúdo removido e denúncias encerradas.'
          : action === 'dismiss'
            ? 'Denúncias descartadas.'
            : 'Denúncias marcadas como resolvidas.',
      );
      return true;
    } catch (error) {
      const { status, message } = readApiError(error);
      this.error.set(
        status === 404
          ? 'Essas denúncias já foram decididas. Atualize a fila.'
          : message && status === 400
            ? message
            : 'Não foi possível registrar a decisão. Tente de novo.',
      );
      return false;
    } finally {
      this.busy.set(null);
    }
  }
}
