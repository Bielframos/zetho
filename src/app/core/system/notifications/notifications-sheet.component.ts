import { UiFounderBadge } from '../../../shared/ui/founder-badge';
import { UiSheet } from '../../../shared/ui/sheet.directive';
import { Component, computed, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import {
  InAppNotification,
  InAppNotificationStore,
} from './in-app-notification.store';
import { NotificationStore } from './notification.store';
import {
  isSafeInternalUrl,
  linkedNotificationCopy,
} from './notification-kinds';
import { AuthStore } from '../../auth/auth.store';
import { achievementsLink } from '../../achievements/badge-celebration';

type NotificationFilter = 'all' | 'unread' | 'invites';

@Component({
  selector: 'app-notifications-sheet',
  standalone: true,
  imports: [UiFounderBadge, CommonModule, UiSheet],
  styles: `
    .notification-actions button {
      position: relative;
    }

    .notification-actions button::after {
      content: attr(aria-label);
      position: absolute;
      inset-inline-end: 0;
      bottom: calc(100% + 0.375rem);
      z-index: 1;
      padding: 0.25rem 0.5rem;
      border-radius: 0.375rem;
      background: var(--gray-12);
      color: var(--gray-1);
      font-size: 0.75rem;
      line-height: 1.25rem;
      white-space: nowrap;
      pointer-events: none;
      visibility: hidden;
    }

    .notification-actions button:focus-visible::after {
      visibility: visible;
    }

    @media (hover: hover) {
      .notification-actions button:hover::after {
        visibility: visible;
        transition: visibility 0s 0.3s;
      }
    }
  `,
  template: `
    <!-- Bell Trigger Button -->
    <button
      type="button"
      (click)="toggleSheet()"
      class="relative flex cursor-pointer items-center justify-center border-gray-6 text-gray-11 transition-colors hover:bg-gray-3 hover:text-gray-12 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-focus-ring"
      [ngClass]="
        variant() === 'appShell'
          ? 'h-full w-14 border-b border-l bg-gray-1/50 backdrop-blur-lg'
          : variant() === 'menu'
            ? 'w-full justify-start gap-3 rounded-lg px-3 py-3 text-sm'
            : variant() === 'nav'
              ? 'h-11 w-full rounded-lg'
              : 'h-12 w-12 rounded-full border bg-gray-1/95 shadow-lg backdrop-blur'
      "
      [class.bg-gray-3]="variant() === 'nav' && isOpen()"
      [class.text-gray-12]="variant() === 'nav' && isOpen()"
      [attr.aria-label]="
        store.unreadCount() > 0
          ? 'Notificações, ' + store.unreadCount() + ' não lidas'
          : 'Notificações'
      "
      [attr.aria-expanded]="isOpen()"
    >
      <i class="ph ph-bell text-xl" aria-hidden="true"></i>
      @if (variant() === 'menu') {
        <span class="text-sm">Notificações</span>
      }
      @if (store.unreadCount() > 0) {
        <span
          class="absolute top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-blue-9 px-1 text-[10px] font-semibold leading-none text-white"
          [class.right-2]="variant() !== 'nav'"
          [class.left-1/2]="variant() === 'nav'"
          [class.ml-1]="variant() === 'nav'"
          aria-hidden="true"
        >
          {{ store.unreadCount() }}
        </span>
      }
    </button>

    <dialog
      uiSheet
      [(sheetOpen)]="isOpen"
      class="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md border-0 border-l border-gray-4 bg-gray-1 p-0 text-gray-12 open:flex open:flex-col"
      aria-label="Notificações"
    >
      <header
        class="flex shrink-0 items-center justify-between gap-2 border-b border-gray-6 px-3 py-3 sm:px-4"
      >
        <h2 class="text-lg font-medium text-gray-12">Notificações</h2>

        <div class="flex shrink-0 items-center gap-1">
          <button
            type="button"
            (click)="markAllAsRead()"
            class="ui-ghost-btn size-9 rounded-lg p-0 aria-disabled:cursor-default aria-disabled:text-gray-10 aria-disabled:hover:bg-transparent"
            [attr.aria-disabled]="store.unreadCount() === 0"
            aria-label="Marcar todas como lidas"
            title="Marcar todas como lidas"
          >
            <i class="ph ph-checks" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            (click)="openPreferences()"
            class="ui-ghost-btn size-9 rounded-lg p-0"
            aria-label="Preferências de notificação"
            title="Preferências de notificação"
          >
            <i class="ph ph-gear-six" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            (click)="closeSheet()"
            autofocus
            class="ui-ghost-btn size-9 rounded-lg p-0"
            aria-label="Fechar notificações"
          >
            <i class="ph ph-x" aria-hidden="true"></i>
          </button>
        </div>
      </header>

      <div
        #filters
        role="group"
        aria-label="Filtrar notificações"
        class="grid shrink-0 grid-cols-[1fr_auto_1fr] gap-1 border-b border-gray-6 px-3 py-2 sm:px-4"
      >
        @for (option of filterOptions; track option.key) {
          <button
            type="button"
            class="ui-ghost-btn min-h-11 gap-1.5 rounded-lg px-2 text-sm font-medium whitespace-nowrap aria-pressed:bg-blue-3 aria-pressed:text-blue-11"
            [attr.aria-pressed]="filter() === option.key"
            (click)="filter.set(option.key); notificationList.scrollTop = 0"
          >
            {{ option.label }}
            @if (option.key === 'unread' && store.unreadCount() > 0) {
              <span class="rounded-full bg-blue-4 px-1.5 text-xs leading-5 font-medium tabular-nums text-blue-11">
                {{ store.unreadCount() }}
              </span>
            }
          </button>
        }
      </div>

      <div #notificationList class="min-h-0 flex-1 overflow-y-auto overscroll-contain discreet-scrollbar">
        <div class="divide-y divide-gray-6">
          @for (notif of visibleNotifications(); track notif.id || notif.$id) {
            <article
              class="relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 border-s-2 border-s-transparent px-3 pt-3 pb-2 sm:px-4"
              [class.border-s-blue-9]="!notif.read"
              [class.bg-blue-2]="!notif.read"
            >
              <div class="relative" aria-hidden="true">
                @if (notif.avatarUrl) {
                  <img [src]="notif.avatarUrl" alt="" class="size-9 rounded-full bg-gray-3 object-cover" />
                  <span class="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-gray-6 bg-gray-1 text-blue-11">
                    <i [class]="'ph ' + notificationIcon(notif)" class="text-xs"></i>
                  </span>
                } @else {
                  <span class="flex size-9 items-center justify-center rounded-full border border-blue-6 bg-blue-3 text-blue-11">
                    <i [class]="'ph ' + notificationIcon(notif)"></i>
                  </span>
                }
              </div>

              <div class="@container min-w-0">
                <h3 class="text-sm leading-5 font-medium wrap-anywhere text-gray-12">
                  {{ notif.title }}
                  @if (notif.senderGamertag && !showSender(notif)) {
                    <ui-founder-badge [gamertag]="notif.senderGamertag" />
                  }
                </h3>
                @if (notif.senderGamertag && showSender(notif)) {
                  <p class="mt-1 text-xs wrap-anywhere text-gray-11">
                    {{ notif.senderGamertag }}
                    <ui-founder-badge [gamertag]="notif.senderGamertag" />
                  </p>
                }
                @if (notif.message) {
                  <p
                    class="mt-1 text-sm leading-5 wrap-anywhere whitespace-pre-line text-gray-11"
                    [class.line-clamp-4]="notif.type === 'game_comment' && isSafeInternalUrl(notif.targetUrl)"
                  >
                    {{ notif.message }}
                  </p>
                }

                @if (notif.type === 'session_invite' && notif.status === 'pending') {
                  <div class="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      (click)="focusFilter(filters); onConfirm(notif)"
                      [disabled]="isProcessing(notif)"
                      class="ui-primary-btn gap-1 rounded-md px-2 py-1 text-sm leading-5"
                      aria-label="Confirmar convite"
                    >
                      @if (isProcessing(notif)) {
                        <i class="ph ph-spinner animate-spin text-base" aria-hidden="true"></i>
                      } @else {
                        <i class="ph ph-check text-base" aria-hidden="true"></i>
                      }
                      Confirmar
                    </button>
                    <button
                      type="button"
                      (click)="focusFilter(filters); onDecline(notif)"
                      [disabled]="isProcessing(notif)"
                      class="ui-secondary-btn gap-1 rounded-md px-2 py-1 text-sm leading-5"
                      aria-label="Recusar convite"
                    >
                      <i class="ph ph-x text-base" aria-hidden="true"></i>
                      Recusar
                    </button>
                  </div>
                } @else if (notif.status === 'accepted') {
                  <span
                    class="mt-2 inline-flex items-center gap-1 rounded-full bg-success-bg px-2 py-0.5 text-xs text-success"
                  >
                    <i class="ph ph-check-circle"></i>
                    Convite aceito
                  </span>
                } @else if (notif.status === 'declined') {
                  <span
                    class="mt-2 inline-flex items-center gap-1 rounded-full bg-danger-bg px-2 py-0.5 text-xs text-danger"
                  >
                    <i class="ph ph-x-circle"></i>
                    Convite recusado
                  </span>
                } @else if (notif.status === 'cancelled') {
                  <span
                    class="mt-2 inline-flex items-center gap-1 rounded-full bg-gray-3 px-2 py-0.5 text-xs text-gray-11"
                  >
                    <i class="ph ph-x-circle"></i>
                    Convite cancelado
                  </span>
                }

                <footer class="relative mt-1 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-11 @min-[14rem]:pe-21">
                  <div class="flex min-w-0 flex-wrap items-center gap-x-2 wrap-anywhere">
                    @if (!notif.read) {
                      <span class="inline-flex items-center gap-1.5 font-medium text-blue-11">
                        <span class="size-1.5 rounded-full bg-blue-9" aria-hidden="true"></span>
                        Não lida
                      </span>
                    }
                    <span>{{ notif.createdAt }}</span>
                  </div>
                  <div class="notification-actions end-0 bottom-0 ms-auto flex flex-wrap justify-end gap-1 @min-[14rem]:absolute">
                    @if (notif.sessionId) {
                      <button
                        type="button"
                        (click)="onViewSession(notif)"
                        class="ui-ghost-btn size-9 rounded-lg text-blue-11"
                        data-size="icon"
                        aria-label="Ver Jogatina"
                      >
                        <i class="ph ph-arrow-right" aria-hidden="true"></i>
                      </button>
                    }

                    @if (notif.type === 'game_comment' && isSafeInternalUrl(notif.targetUrl)) {
                      <button
                        type="button"
                        (click)="onViewGameComment(notif)"
                        class="ui-ghost-btn size-9 rounded-lg text-blue-11"
                        data-size="icon"
                        aria-label="Ver discussão no Fórum"
                      >
                        <i class="ph ph-arrow-right" aria-hidden="true"></i>
                      </button>
                    }

                    @if (notif.type === 'badge_unlocked') {
                      <button
                        type="button"
                        (click)="onViewAchievements(notif)"
                        class="ui-ghost-btn size-9 rounded-lg text-blue-11"
                        data-size="icon"
                        aria-label="Ver conquistas"
                      >
                        <i class="ph ph-arrow-right" aria-hidden="true"></i>
                      </button>
                    }

                    @if (targetLink(notif); as link) {
                      <button
                        type="button"
                        (click)="onOpenTarget(notif)"
                        class="ui-ghost-btn size-9 rounded-lg text-blue-11"
                        data-size="icon"
                        [attr.aria-label]="link.label"
                      >
                        <i class="ph ph-arrow-right" aria-hidden="true"></i>
                      </button>
                    }
                    <button
                      type="button"
                      (click)="focusFilter(filters); deleteNotification(notif)"
                      class="ui-ghost-btn size-9 rounded-lg hover:bg-danger-bg hover:text-danger"
                      data-size="icon"
                      aria-label="Excluir notificação"
                    >
                      <i class="ph ph-trash" aria-hidden="true"></i>
                    </button>
                  </div>
                </footer>
              </div>
            </article>
          } @empty {
            <div class="px-4 py-12 text-center" role="status">
              <i [class]="'ph text-3xl text-gray-11 ' + emptyState().icon" aria-hidden="true"></i>
              <p class="mt-3 text-sm text-gray-11">{{ emptyState().label }}</p>
            </div>
          }
        </div>
      </div>
    </dialog>
  `,
})
export class NotificationsSheetComponent {
  store = inject(InAppNotificationStore);
  private toastStore = inject(NotificationStore);
  private router = inject(Router);
  private authStore = inject(AuthStore);
  private document = inject(DOCUMENT);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly filter = signal<NotificationFilter>('all');
  readonly filterOptions = [
    { key: 'all', label: 'Todas', icon: 'ph-bell-slash', empty: 'Nenhuma notificação' },
    { key: 'unread', label: 'Não lidas', icon: 'ph-checks', empty: 'Nenhuma notificação não lida' },
    { key: 'invites', label: 'Convites', icon: 'ph-envelope-simple', empty: 'Nenhum convite de Jogatina' },
  ] as const;
  readonly emptyState = computed(() => {
    const option = this.filterOptions.find((option) => option.key === this.filter())!;
    return { icon: option.icon, label: option.empty };
  });
  private readonly notifications = computed(() =>
    this.store.notifications().map((notification) => ({
      ...notification,
      message: this.notificationMessage(notification),
    })),
  );
  readonly visibleNotifications = computed(() => {
    const list = this.notifications();
    switch (this.filter()) {
      case 'unread':
        return list.filter((notification) => !notification.read);
      case 'invites':
        return list.filter((notification) => notification.type === 'session_invite');
      default:
        return list;
    }
  });

  /** `nav`: botão da barra inferior mobile (área de toque de 44px). */
  variant = input<'appShell' | 'floating' | 'menu' | 'nav'>('floating');
  isOpen = signal(false);
  processingIds = signal(new Set<string>());

  isProcessing(notif: InAppNotification) {
    return this.processingIds().has(notif.id || notif.$id || '');
  }

  toggleSheet() {
    const open = !this.isOpen();
    this.isOpen.set(open);
    if (open) void this.store.loadNotifications();
  }

  closeSheet() {
    this.isOpen.set(false);
  }

  openPreferences() {
    this.closeSheet();
    void this.router.navigate(['/minha-conta'], { queryParams: { aba: 'notificacoes' } });
  }

  async onConfirm(notif: InAppNotification) {
    const id = notif.id || notif.$id || '';
    this.setProcessing(id, true);
    try {
      await this.store.acceptSessionInvite(id);
      this.toastStore.show({
        message: 'Convite da Jogatina aceito!',
        type: 'success',
      });
    } catch (error) {
      this.toastStore.show({
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível aceitar o convite.',
        type: 'error',
      });
    } finally {
      this.setProcessing(id, false);
    }
  }

  async onDecline(notif: InAppNotification) {
    const id = notif.id || notif.$id || '';
    this.setProcessing(id, true);
    try {
      await this.store.declineSessionInvite(id);
      this.toastStore.show({
        message: 'Convite da Jogatina recusado.',
        type: 'info',
      });
    } catch (error) {
      this.toastStore.show({
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível recusar o convite.',
        type: 'error',
      });
    } finally {
      this.setProcessing(id, false);
    }
  }

  onViewSession(notif: InAppNotification) {
    const id = notif.id || notif.$id || '';
    this.store.markAsRead(id);
    this.closeSheet();
    void this.router.navigate(['/sessions'], {
      queryParams: { id: notif.sessionId },
    });
  }

  onViewGameComment(notif: InAppNotification) {
    if (
      notif.type !== 'game_comment' ||
      !notif.targetUrl ||
      !this.isSafeInternalUrl(notif.targetUrl)
    ) {
      return;
    }

    const id = notif.id || notif.$id || '';
    void this.store.markAsRead(id);
    this.closeSheet();
    void this.router.navigateByUrl(notif.targetUrl);
  }

  onViewAchievements(notif: InAppNotification) {
    const gamertag = this.authStore.profile()?.gamertag;
    if (notif.type !== 'badge_unlocked' || !gamertag) return;

    const id = notif.id || notif.$id || '';
    if (!notif.read) void this.store.markAsRead(id).catch(() => undefined);
    this.closeSheet();
    void this.router.navigate(achievementsLink(gamertag), {
      queryParams: notif.entityId ? { insignia: notif.entityId } : {},
    });
  }

  readonly isSafeInternalUrl = isSafeInternalUrl;

  notificationIcon(notif: InAppNotification) {
    switch (notif.type) {
      case 'session_invite': return 'ph-envelope-simple';
      case 'session_reminder': return 'ph-clock';
      case 'session_rsvp': return 'ph-users';
      case 'session_update': return 'ph-calendar';
      case 'entry_comment':
      case 'game_comment': return 'ph-chat-circle-text';
      case 'badge_unlocked': return 'ph-medal';
      default: return linkedNotificationCopy(notif.type, notif.actorCount)?.icon ?? 'ph-bell';
    }
  }

  showSender(notif: InAppNotification) {
    const sender = notif.senderGamertag?.toLocaleLowerCase();
    if (!sender) return false;
    const words = `${notif.title} ${notif.message ?? ''}`
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}_]+/u);
    return !words.includes(sender);
  }

  private notificationMessage(notif: InAppNotification) {
    const message = notif.message ?? notif.body ?? '';
    if (notif.type !== 'entry_comment' && notif.type !== 'game_comment') return message;
    if (!this.isBrowser || !/[<&]/.test(message)) return message;

    // O template é inerte. Apenas seu texto é exibido via interpolação.
    const template = this.document.createElement('template');
    template.innerHTML = message;
    for (const element of template.content.querySelectorAll('script, style')) {
      element.remove();
    }
    for (const element of template.content.querySelectorAll('p, div, blockquote, li, br')) {
      element.after(this.document.createTextNode('\n'));
    }
    return (template.content.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  }

  focusFilter(filters: HTMLElement) {
    filters.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  async markAllAsRead() {
    if (!this.store.unreadCount()) return;
    try {
      await this.store.markAllAsRead();
    } catch {
      this.toastStore.show({ type: 'error', message: 'Não foi possível marcar as notificações como lidas.' });
    }
  }

  async deleteNotification(notif: InAppNotification) {
    try {
      await this.store.deleteNotification(notif.id || notif.$id || '');
    } catch {
      this.toastStore.show({ type: 'error', message: 'Não foi possível excluir a notificação.' });
    }
  }

  /** Destino dos avisos sociais e de lançamento, só se for caminho interno. */
  targetLink(notif: InAppNotification) {
    if (!isSafeInternalUrl(notif.targetUrl)) return null;
    return linkedNotificationCopy(notif.type, notif.actorCount);
  }

  onOpenTarget(notif: InAppNotification) {
    if (!this.targetLink(notif) || !notif.targetUrl) return;
    const id = notif.id || notif.$id || '';
    if (!notif.read) void this.store.markAsRead(id).catch(() => undefined);
    this.closeSheet();
    void this.router.navigateByUrl(notif.targetUrl);
  }

  private setProcessing(id: string, active: boolean) {
    this.processingIds.update((current) => {
      const next = new Set(current);
      active ? next.add(id) : next.delete(id);
      return next;
    });
  }
}
