import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PublicListsPage } from './public-lists';
import { DashboardService } from '../../../dashboard/dashboard.service';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

const trendingList = (id: string, extra: Record<string, unknown> = {}) => ({
  $id: id,
  ownerFingerprint: 'fp-' + id,
  title: 'Em alta ' + id,
  slug: 'em-alta-' + id,
  itemCount: 3,
  likeCount: 9,
  saveCount: 1,
  latestAdditions: [],
  likedByMe: false,
  savedByMe: false,
  author: { gamertag: 'autor-' + id, avatarUrl: null },
  ...extra,
});

const recentList = (id: string) => ({
  ...trendingList(id),
  title: 'Recente ' + id,
  slug: 'recente-' + id,
});

describe('PublicListsPage', () => {
  let fixture: ComponentFixture<PublicListsPage>;
  let component: PublicListsPage;
  let getPublicListsSpy: jasmine.Spy;
  let getTrendingListsSpy: jasmine.Spy;

  beforeEach(async () => {
    getPublicListsSpy = jasmine
      .createSpy('getPublicLists')
      .and.resolveTo({ items: [], total: 0, page: 1, hasMore: false });
    getTrendingListsSpy = jasmine
      .createSpy('getTrendingLists')
      .and.resolveTo({ items: [] });

    await TestBed.configureTestingModule({
      imports: [PublicListsPage],
      providers: [
        provideRouter([]),
        {
          provide: DashboardService,
          useValue: {
            getPublicLists: getPublicListsSpy,
            getTrendingLists: getTrendingListsSpy,
          },
        },
      ],
    }).compileComponents();
  });

  function create() {
    fixture = TestBed.createComponent(PublicListsPage);
    component = fixture.componentInstance;
  }

  it('abre em "Em alta" usando o ranking de listas, sem paginação', async () => {
    getTrendingListsSpy.and.resolveTo({
      items: [
        trendingList('a'),
        trendingList('zetho', {
          ownerFingerprint: 'system:zetho',
          slug: 'oficial',
          author: undefined,
        }),
      ],
    });
    create();
    await flush();
    fixture.detectChanges();

    expect(getTrendingListsSpy).toHaveBeenCalledTimes(1);
    expect(getPublicListsSpy).not.toHaveBeenCalled();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    expect(tabs[0].textContent).toContain('Em alta');
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    const items = fixture.nativeElement.querySelectorAll(
      'ul[aria-label="Listas em alta"] > li',
    );
    expect(items.length).toBe(2);
    // Listas oficiais continuam com selo e rota própria também no ranking.
    expect(items[1].textContent).toContain('Criada pelo Zetho');
    expect(items[1].querySelector('a').getAttribute('href')).toBe(
      '/listas/oficial',
    );
    expect(component.hasMore()).toBeFalse();
    expect(fixture.nativeElement.textContent).not.toContain(
      'foram carregadas',
    );
  });

  it('troca para "Recentes", guarda a escolha na URL e pagina', async () => {
    getTrendingListsSpy.and.resolveTo({ items: [trendingList('a')] });
    getPublicListsSpy.and.callFake(async (page: number) => ({
      items: [recentList('r' + page)],
      total: 2,
      page,
      pageSize: 12,
      totalPages: 2,
      hasMore: page < 2,
    }));
    create();
    await flush();

    component.selectView('recent');
    await fixture.whenStable();
    await flush();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toContain('ordem=recentes');
    expect(component.view()).toBe('recent');
    expect(component.lists().map((list) => list.$id)).toEqual(['r1']);

    await component.loadMore();
    expect(component.lists().map((list) => list.$id)).toEqual(['r1', 'r2']);
    expect(component.hasMore()).toBeFalse();
  });

  it('descarta respostas atrasadas ao alternar Em alta → Recentes → Em alta', async () => {
    const firstTrending = deferred<{ items: unknown[] }>();
    const recent = deferred<unknown>();
    const secondTrending = deferred<{ items: unknown[] }>();
    getTrendingListsSpy.and.returnValues(
      firstTrending.promise,
      secondTrending.promise,
    );
    getPublicListsSpy.and.returnValue(recent.promise);
    create();

    const router = TestBed.inject(Router);
    await router.navigate([], { queryParams: { ordem: 'recentes' } });
    await router.navigate([], { queryParams: { ordem: null } });
    expect(component.view()).toBe('trending');

    secondTrending.resolve({ items: [trendingList('novo')] });
    await flush();
    firstTrending.resolve({ items: [trendingList('antigo')] });
    recent.resolve({
      items: [recentList('r1')],
      total: 1,
      page: 1,
      pageSize: 12,
      totalPages: 1,
      hasMore: false,
    });
    await flush();

    expect(component.lists().map((list) => list.$id)).toEqual(['novo']);
    expect(component.loading()).toBeFalse();
  });

  it('mostra erro com nova tentativa quando o ranking falha', async () => {
    getTrendingListsSpy.and.rejectWith(new Error('offline'));
    spyOn(console, 'error');
    create();
    await flush();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Não foi possível carregar as listas em alta.',
    );
    getTrendingListsSpy.and.resolveTo({ items: [trendingList('a')] });
    await component.retry();
    expect(component.lists().length).toBe(1);
    expect(component.error()).toBeNull();
  });

  it('renders skeleton items with border-b and sm:odd:border-r during loading', () => {
    create();
    component.loading.set(true);
    fixture.detectChanges();

    const skeletons = fixture.nativeElement.querySelectorAll(
      '[aria-label="Carregando listas públicas"] > div',
    );
    expect(skeletons.length).toBe(6);
    expect(skeletons[0].classList.contains('sm:odd:border-r')).toBeTrue();
    expect(skeletons[0].classList.contains('sm:border-b')).toBeTrue();
  });

  it('renders list items with border-b and sm:odd:border-r', async () => {
    getPublicListsSpy.and.returnValue(new Promise(() => undefined));
    create();
    component.view.set('recent');
    component.loading.set(false);
    component.lists.set([
      {
        $id: 'list-1',
        title: 'Melhores RPGs',
        slug: 'melhores-rpgs',
        itemCount: 10,
        likeCount: 5,
        saveCount: 2,
        author: { gamertag: 'gamer1' },
      } as any,
      {
        $id: 'list-2',
        title: 'Indies Favoritos',
        ownerFingerprint: 'system:zetho',
        slug: 'indies-favoritos',
        itemCount: 5,
        likeCount: 1,
        saveCount: 0,
        author: null,
      } as any,
    ]);
    fixture.detectChanges();

    const items = fixture.nativeElement.querySelectorAll('ul[aria-label="Listas públicas"] > li');
    expect(items.length).toBe(2);
    expect(items[0].textContent).not.toContain('Criada pelo Zetho');
    expect(items[1].textContent).toContain('Criada pelo Zetho');
    expect(items[1].querySelector('a').getAttribute('href')).toBe('/listas/indies-favoritos');
    expect(fixture.nativeElement.querySelector('app-system-lists')).toBeNull();
    expect(items[0].classList.contains('sm:odd:border-r')).toBeTrue();
    expect(items[0].classList.contains('sm:border-b')).toBeTrue();
  });
});
