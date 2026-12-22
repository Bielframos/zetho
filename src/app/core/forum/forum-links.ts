import {
  ComponentRef,
  Directive,
  inject,
  OnDestroy,
  ViewContainerRef,
} from '@angular/core';
import { Router } from '@angular/router';
import { mentionTarget } from '../../shared/ui/rich-text-editor/mention';
import { ForumMentionCard } from './forum-mention-card';

let nextPreviewId = 0;

/** O Angular sanitiza o HTML e a diretiva trata as interações com as menções. */
@Directive({
  selector: '[forumLinks]',
  host: {
    class: 'forum-mentions',
    '(click)': 'navigate($event)',
    '(pointerover)': 'show($event)',
    '(pointerout)': 'leave($event)',
    '(focusin)': 'show($event)',
    '(focusout)': 'leave($event)',
  },
})
export class ForumLinks implements OnDestroy {
  private readonly router = inject(Router);
  private readonly container = inject(ViewContainerRef);
  private anchor?: HTMLAnchorElement;
  private card?: ComponentRef<ForumMentionCard>;
  private timer?: ReturnType<typeof setTimeout>;

  show(event: PointerEvent | FocusEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return;
    const anchor =
      event.target instanceof Element ? event.target.closest('a') : null;
    const target = mentionTarget(anchor?.getAttribute('href') ?? '');
    if (!anchor || !target) return;
    clearTimeout(this.timer);
    if (anchor === this.anchor && this.card) return;
    this.hide();
    this.anchor = anchor;
    this.timer = setTimeout(() => {
      if (!anchor.isConnected) return;
      const card = this.container.createComponent(ForumMentionCard);
      this.card = card;
      card.setInput('target', target);
      card.changeDetectorRef.detectChanges();
      const panel: HTMLElement = card.location.nativeElement;
      panel.id = 'mention-preview-' + nextPreviewId++;
      anchor.setAttribute('aria-describedby', panel.id);
      panel.showPopover();
      const bounds = anchor.getBoundingClientRect();
      const above =
        window.innerHeight - bounds.bottom < 220 &&
        bounds.top > window.innerHeight / 2;
      const left = Math.min(
        bounds.left,
        window.innerWidth - panel.offsetWidth - 8,
      );
      panel.style.left = Math.max(8, left) + 'px';
      if (above)
        panel.style.bottom = window.innerHeight - bounds.top + 6 + 'px';
      else panel.style.top = bounds.bottom + 6 + 'px';
      panel.onpointerenter = () => clearTimeout(this.timer);
      panel.onpointerleave = () => this.hide();
      const controller = new AbortController();
      const options = { signal: controller.signal };
      window.addEventListener('scroll', () => this.hide(), {
        ...options,
        capture: true,
      });
      window.addEventListener('resize', () => this.hide(), options);
      document.addEventListener(
        'keydown',
        (key) => {
          if (key.key === 'Escape') this.hide();
        },
        options,
      );
      card.onDestroy(() => controller.abort());
    }, 160);
  }

  leave(event: PointerEvent | FocusEvent) {
    if (
      !this.anchor ||
      (event.relatedTarget instanceof Node &&
        this.anchor.contains(event.relatedTarget))
    )
      return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), 120);
  }

  private hide() {
    clearTimeout(this.timer);
    this.anchor?.removeAttribute('aria-describedby');
    this.anchor = undefined;
    this.card?.destroy();
    this.card = undefined;
  }

  ngOnDestroy() {
    this.hide();
  }

  navigate(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest('a');
    const href = link?.getAttribute('href');
    if (!href || link?.target || !mentionTarget(href)) return;
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    this.hide();
    event.preventDefault();
    void this.router.navigateByUrl(href);
  }
}
