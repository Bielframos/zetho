import { TestBed } from '@angular/core/testing';
import { GameRepository } from '../games/games.repository';
import { ListService } from '../lists/list.service';
import { UserProfileService } from '../userProfiles/userProfile.service';
import { ZEntryService } from '../zEntries/zEntries.service';
import { ForumMentionCard } from './forum-mention-card';

describe('ForumMentionCard', () => {
  const urls = ['red', 'blue', 'green', 'purple'].map(
    (color) =>
      `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" fill="${color}"/>`,
  );
  const getItems = jasmine.createSpy('getItems');

  async function renderList(data: object) {
    const list = {
      $id: '123',
      slug: 'indies',
      title: 'Indies',
      ownerFingerprint: 'ana',
      isPublic: true,
      itemCount: 5,
      ...data,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: GameRepository, useValue: {} },
        { provide: ZEntryService, useValue: {} },
        {
          provide: UserProfileService,
          useValue: { getProfileByGamertag: async () => ({ fingerprint: 'ana' }) },
        },
        {
          provide: ListService,
          useValue: { getLists: async () => ({ rows: [list] }), getItems },
        },
      ],
    });
    const fixture = TestBed.createComponent(ForumMentionCard);
    fixture.componentRef.setInput('target', {
      type: 'listas',
      owner: 'Ana',
      id: list.slug,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement;
    const covers = () =>
      Array.from(card.querySelectorAll('img'), (img) => img.getAttribute('src'));
    return { card, covers, fixture };
  }

  beforeEach(() => getItems.calls.reset());

  it('shows the singular count alongside the list title', async () => {
    const { card } = await renderList({ itemCount: 1, coverImageUrls: [urls[0]] });
    const count = card.querySelector('small');
    expect(count?.textContent).toContain('1 jogo');
    expect(count?.parentElement?.textContent?.trim()).toBe('Indies · 1 jogo');
  });

  it('prefers up to three curated covers and removes only broken images', async () => {
    const { card, covers, fixture } = await renderList({
      coverImageUrls: urls,
      latestAdditions: [JSON.stringify({ gameCoverUrl: urls[3] })],
    });
    expect(covers()).toEqual(urls.slice(0, 3));
    expect(getItems).not.toHaveBeenCalled();
    card.querySelectorAll('img')[1].dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(covers()).toEqual([urls[0], urls[2]]);
  });

  it('reads recent additions and fills missing covers from distinct list games', async () => {
    getItems.and.resolveTo({
      rows: urls.slice(0, 3).map((coverUrl) => ({ game: { coverUrl } })),
    });
    const { covers } = await renderList({
      latestAdditions: ['bad json', JSON.stringify({ gameCoverUrl: urls[1] })],
    });
    expect(getItems).toHaveBeenCalledOnceWith({ listId: '123', limit: 3 });
    expect(covers()).toEqual([urls[1], urls[0], urls[2]]);
  });

  it('keeps the summary when the games are unavailable', async () => {
    getItems.and.rejectWith(new Error('Unavailable'));
    const { card, covers } = await renderList({});
    expect(card.textContent).toContain('Indies');
    expect(covers()).toEqual([]);
  });

  it('does not load or reveal covers for private lists', async () => {
    const { card, covers } = await renderList({
      isPublic: false,
      coverImageUrls: [urls[0]],
    });
    expect(getItems).not.toHaveBeenCalled();
    expect(covers()).toEqual([]);
    expect(card.textContent).toContain('Prévia indisponível');
    expect(card.querySelector('small')).toBeNull();
  });
});
