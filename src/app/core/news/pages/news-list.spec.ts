import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SeoService } from '../../system/seo/seo.service';
import { NewsService } from '../news.service';
import type { NewsListResponse, NewsSummary } from '../news.types';
import { NewsListPage } from './news-list';

function summary(id: string, tags: string[] = ['RPG']): NewsSummary {
  return {
    $id: id,
    $createdAt: '2026-11-01T12:00:00.000Z',
    $updatedAt: '2026-11-01T12:00:00.000Z',
    title: `Notícia ${id}`,
    subtitle: null,
    slug: `noticia-${id}`,
    tags,
    author: null,
  };
}

function response(items: NewsSummary[]): NewsListResponse {
  return { items, page: 1, pageSize: 20, total: items.length, hasMore: false };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('NewsListPage tag filter', () => {
  let list: jasmine.Spy;
  let popularTags: jasmine.Spy;
  let apply: jasmine.Spy;

  async function open(url: string, waitStable = true) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'noticias', component: NewsListPage }]),
        { provide: NewsService, useValue: { list, popularTags } },
        {
          provide: SeoService,
          useValue: { apply, toAbsoluteUrl: (path: string) => `https://app.test${path}` },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(url, NewsListPage);
    if (waitStable) await harness.fixture.whenStable();
    else await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    return { harness, page, root: () => harness.routeNativeElement as HTMLElement };
  }

  beforeEach(() => {
    apply = jasmine.createSpy('apply');
    popularTags = jasmine.createSpy('popularTags').and.resolveTo({
      items: [
        { tag: 'Nintendo', count: 4 },
        { tag: 'RPG', count: 2 },
      ],
      limit: 12,
    });
    list = jasmine
      .createSpy('list')
      .and.callFake(async ({ tag }: { tag?: string }) =>
        response([summary(tag ? `com-${tag}` : 'todas', ['Nintendo', 'RPG'])]),
      );
  });

  it('reads the tag from the URL, filters the API and keeps the page out of the index', async () => {
    const { root } = await open('/noticias?tag=Nintendo');
    expect(list).toHaveBeenCalledWith(jasmine.objectContaining({ tag: 'Nintendo', page: 1 }));
    expect(root().querySelector('h1')?.textContent).toContain('#Nintendo');
    expect(root().textContent).toContain('Notícia com-Nintendo');
    expect(apply).toHaveBeenCalledWith(
      jasmine.objectContaining({
        canonical: '/noticias?tag=Nintendo',
        robots: 'noindex,follow',
      }),
    );
  });

  it('shows popular tags as links, marks the active one and links item tags to the filter', async () => {
    const { root } = await open('/noticias?tag=Indie');
    const chips = Array.from(
      root().querySelectorAll('nav[aria-label="Filtrar notícias por tag"] a'),
    ) as HTMLAnchorElement[];
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual([
      'Todas',
      '#Indie',
      '#Nintendo',
      '#RPG',
    ]);
    expect(chips[1].getAttribute('aria-current')).toBe('page');
    expect(chips[0].getAttribute('href')).toBe('/noticias');
    expect(chips[2].getAttribute('href')).toBe('/noticias?tag=Nintendo');

    const itemTag = Array.from(
      root().querySelectorAll('app-news-item a'),
    ).find((link) => link.textContent?.trim() === '#RPG') as HTMLAnchorElement;
    expect(itemTag.getAttribute('href')).toBe('/noticias?tag=RPG');
  });

  it('switches filters through links and ignores a late answer from the previous tag', async () => {
    const slow = deferred<NewsListResponse>();
    list.and.callFake(({ tag }: { tag?: string }) =>
      tag === 'RPG' && list.calls.count() === 1
        ? slow.promise
        : Promise.resolve(response([summary(`novo-${tag ?? 'todas'}`)])),
    );
    const { harness, page } = await open('/noticias?tag=RPG', false);

    await harness.navigateByUrl('/noticias');
    await new Promise((resolve) => setTimeout(resolve));
    slow.resolve(response([summary('antigo')]));
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(page.tag()).toBeNull();
    expect(page.items().map((item) => item.$id)).toEqual(['novo-todas']);
    expect(apply).toHaveBeenCalledWith(
      jasmine.objectContaining({ canonical: '/noticias', robots: 'index,follow' }),
    );
  });

  it('keeps the list working when popular tags are unavailable and explains an empty filter', async () => {
    popularTags.and.rejectWith(new Error('404'));
    list.and.resolveTo(response([]));
    const { root } = await open('/noticias?tag=Raro');
    expect(root().textContent).toContain('Nenhuma notícia com #Raro.');
    // Sem tags populares, a faixa ainda mostra a tag ativa e o caminho de volta.
    const chips = root().querySelectorAll('nav[aria-label="Filtrar notícias por tag"] a');
    expect(chips.length).toBe(2);
  });
});
