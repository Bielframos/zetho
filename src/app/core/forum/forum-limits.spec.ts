import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { NotificationStore } from '../system/notifications/notification.store';
import { SeoService } from '../system/seo/seo.service';
import { ZCoinsService } from '../zCoins/zcoins.service';
import {
  checkForumContent,
  FORUM_REPLY_MAX_LENGTH,
  forumPlainText,
} from './forum-limits';
import { ForumService } from './forum.service';
import { ForumPostDetailResponse } from './forum.types';
import { ForumPostPage } from './pages/forum-post/forum-post';

describe('forum limits', () => {
  it('counts visible characters the same way the API does', () => {
    expect(forumPlainText('<p>a<strong>b</strong>c</p><p>d&amp;e</p>')).toBe(
      'abc d&e',
    );
    expect(forumPlainText('<p>linha<br>outra</p>')).toBe('linha outra');
  });

  it('allows a 2.000-character reply with formatting and blocks one character more', () => {
    const formatted = `<p>${'<strong>abcdefghij</strong>'.repeat(200)}</p>`;
    expect(checkForumContent(formatted, FORUM_REPLY_MAX_LENGTH).valid).toBeTrue();

    const tooLong = checkForumContent(
      `<p>${'a'.repeat(FORUM_REPLY_MAX_LENGTH + 1)}</p>`,
      FORUM_REPLY_MAX_LENGTH,
    );
    expect(tooLong.tooLong).toBeTrue();
    expect(tooLong.valid).toBeFalse();
  });

  it('flags markup that would not fit in storage even when the text fits', () => {
    const heavy = `<p>${'<strong><em><s>a</s></em></strong>'.repeat(300)}</p>`;
    const check = checkForumContent(heavy, FORUM_REPLY_MAX_LENGTH);
    expect(check.tooLong).toBeFalse();
    expect(check.markupTooLong).toBeTrue();
    expect(check.valid).toBeFalse();
  });
});

describe('ForumPostPage reply limit', () => {
  const detail: ForumPostDetailResponse = {
    post: {
      $id: 'post1',
      $createdAt: '2026-04-01T12:00:00.000Z',
      gameId: 'g1',
      title: 'Tópico',
      slug: 'topico--post1',
      content: '<p>Conteúdo do tópico</p>',
      excerpt: 'Conteúdo do tópico',
      parentId: null,
      depth: 0,
      voteCount: 0,
      replyCount: 0,
      viewerVote: null,
      author: { $id: 'p2', gamertag: 'maria', avatarUrl: null },
      game: null,
    },
    replies: {
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 1,
      hasMore: false,
    },
    focusedThread: null,
    seo: { indexable: false, canonicalSlug: 'topico--post1', description: '' },
  } as unknown as ForumPostDetailResponse;

  function setup() {
    const forumService = jasmine.createSpyObj<ForumService>('ForumService', [
      'getPostBySlugOrId',
      'getReplies',
      'createReply',
    ]);
    forumService.getPostBySlugOrId.and.resolveTo(detail);
    const show = jasmine.createSpy('show');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ slug: 'topico--post1' })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } },
        {
          provide: AuthStore,
          useValue: {
            user: signal({ $id: 'u1' }),
            profile: signal({ $id: 'p1', gamertag: 'biel' }),
            isAuthenticated: () => true,
            isAdmin: () => false,
          },
        },
        { provide: ForumService, useValue: forumService },
        { provide: NotificationStore, useValue: { show } },
        {
          provide: SeoService,
          useValue: jasmine.createSpyObj('SeoService', [
            'apply',
            'setJsonLd',
            'clearJsonLd',
            'toAbsoluteUrl',
          ]),
        },
        {
          provide: ZCoinsService,
          useValue: { applyInput: jasmine.createSpy().and.resolveTo(undefined) },
        },
      ],
    }).overrideComponent(ForumPostPage, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(ForumPostPage);
    return { fixture, component: fixture.componentInstance, forumService, show };
  }

  it('does not send a reply over the limit', async () => {
    const { fixture, component, forumService } = setup();
    fixture.detectChanges();
    await fixture.whenStable();

    component.rootReplyContent.set(`<p>${'a'.repeat(FORUM_REPLY_MAX_LENGTH + 1)}</p>`);
    expect(component.canSubmitRootReply()).toBeFalse();
    await component.submitRootReply(new Event('submit'));
    expect(forumService.createReply).not.toHaveBeenCalled();
  });

  it('keeps the typed reply when the API rejects it', async () => {
    const { fixture, component, forumService, show } = setup();
    fixture.detectChanges();
    await fixture.whenStable();

    forumService.createReply.and.rejectWith(
      new Error('Resposta excede o limite de 2.000 caracteres'),
    );
    const typed = '<p>Minha resposta cuidadosa</p>';
    component.rootReplyContent.set(typed);
    await component.submitRootReply(new Event('submit'));

    expect(forumService.createReply).toHaveBeenCalled();
    expect(component.rootReplyContent()).toBe(typed);
    expect(show).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'error',
        message: 'Resposta excede o limite de 2.000 caracteres',
      }),
    );
  });
});
