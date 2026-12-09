import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../auth/auth.store';
import {
  DashboardFeedItem,
  DashboardService,
  FeedPage,
} from '../../dashboard.service';
import { DashboardFeedStore } from './dashboard-feed.store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

const item = (id: string, type: DashboardFeedItem['type'] = 'rating') =>
  ({ $id: id, type, $createdAt: '2026-11-30T10:00:00.000Z' }) as DashboardFeedItem;

const page = (ids: string[], hasMore = false, nextCursor: string | null = null): FeedPage => ({
  items: ids.map((id) => item(id)),
  hasMore,
  nextCursor,
});

describe('DashboardFeedStore', () => {
  const user = signal<{ $id: string } | null>({ $id: 'ana' });
  let personal: jasmine.Spy;
  let trending: jasmine.Spy;

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        DashboardFeedStore,
        { provide: AuthStore, useValue: { user } },
        {
          provide: DashboardService,
          useValue: { getPersonalFeed: personal, getTrendingFeed: trending },
        },
      ],
    });
    const store = TestBed.inject(DashboardFeedStore);
    TestBed.tick();
    return store;
  }

  beforeEach(() => {
    user.set({ $id: 'ana' });
    personal = jasmine.createSpy('getPersonalFeed').and.resolveTo(page(['c1']));
    trending = jasmine.createSpy('getTrendingFeed').and.resolveTo(page(['t1']));
    spyOn(console, 'error');
  });

  it('carrega Conexões ao abrir', async () => {
    const store = setup();
    await flush();
    expect(personal).toHaveBeenCalledOnceWith(1, 12, 'connections', null);
    expect(store.items().map((i) => i.$id)).toEqual(['c1']);
    expect(store.showingTrendingFallback()).toBeFalse();
    expect(trending).not.toHaveBeenCalled();
  });

  it('a aba Em alta funciona sem seguir ninguém e pagina pelo cursor', async () => {
    personal.and.resolveTo(page([]));
    trending.and.returnValues(
      Promise.resolve(page(['t1', 't2'], true, 'abcdef012345.2')),
      Promise.resolve(page(['t2', 't3'], false)),
    );
    const store = setup();
    await flush();
    trending.calls.reset();
    trending.and.returnValues(
      Promise.resolve(page(['t1', 't2'], true, 'abcdef012345.2')),
      Promise.resolve(page(['t2', 't3'], false)),
    );

    store.select('trending');
    await flush();
    expect(trending).toHaveBeenCalledWith(12, null);
    await store.loadMore();

    expect(trending.calls.mostRecent().args).toEqual([12, 'abcdef012345.2']);
    // Item repetido entre páginas não aparece duas vezes.
    expect(store.items().map((i) => i.$id)).toEqual(['t1', 't2', 't3']);
    expect(store.hasMore()).toBeFalse();
  });

  it('Conexões vazio segue com o conteúdo Em alta, e rolar continua no Em alta', async () => {
    personal.and.resolveTo(page([]));
    trending.and.returnValues(
      Promise.resolve(page(['t1'], true, 'abcdef012345.1')),
      Promise.resolve(page(['t2'])),
    );
    const store = setup();
    await flush();

    expect(store.tab()).toBe('connections');
    expect(store.showingTrendingFallback()).toBeTrue();
    expect(store.items().map((i) => i.$id)).toEqual(['t1']);

    await store.loadMore();
    expect(personal).toHaveBeenCalledTimes(1);
    expect(store.items().map((i) => i.$id)).toEqual(['t1', 't2']);
  });

  it('se o Em alta falhar no estado vazio, Conexões fica só com as sugestões, sem erro', async () => {
    personal.and.resolveTo(page([]));
    trending.and.rejectWith(new Error('offline'));
    const store = setup();
    await flush();
    expect(store.items()).toEqual([]);
    expect(store.error()).toBeFalse();
    expect(store.showingTrendingFallback()).toBeFalse();
  });

  it('descarta respostas atrasadas no vai e volta Conexões → Em alta → Conexões', async () => {
    const firstConnections = deferred<FeedPage>();
    const slowTrending = deferred<FeedPage>();
    const secondConnections = deferred<FeedPage>();
    personal.and.returnValues(firstConnections.promise, secondConnections.promise);
    trending.and.returnValue(slowTrending.promise);
    const store = setup();

    store.select('trending');
    store.select('connections');
    secondConnections.resolve(page(['novo']));
    await flush();
    firstConnections.resolve(page(['antigo']));
    slowTrending.resolve(page(['alta']));
    await flush();

    expect(store.tab()).toBe('connections');
    expect(store.items().map((i) => i.$id)).toEqual(['novo']);
    expect(store.loading()).toBeFalse();
  });

  it('carregar mais de uma aba anterior não mistura itens nem trava o carregamento', async () => {
    personal.and.resolveTo(page(['c1'], true, 'cursor-1'));
    const store = setup();
    await flush();

    const lateMore = deferred<FeedPage>();
    personal.and.returnValue(lateMore.promise);
    const pending = store.loadMore();
    expect(store.loadingMore()).toBeTrue();

    trending.and.resolveTo(page(['t1'], true, 'abcdef012345.1'));
    store.select('trending');
    await flush();
    lateMore.resolve(page(['c2']));
    await pending;

    expect(store.items().map((i) => i.$id)).toEqual(['t1']);
    expect(store.loadingMore()).toBeFalse();
    trending.and.resolveTo(page(['t2']));
    await store.loadMore();
    expect(store.items().map((i) => i.$id)).toEqual(['t1', 't2']);
  });

  it('mostra erro com nova tentativa na carga e no carregar mais', async () => {
    trending.and.rejectWith(new Error('offline'));
    const store = setup();
    await flush();
    store.select('trending');
    await flush();
    expect(store.error()).toBeTrue();

    trending.and.resolveTo(page(['t1'], true, 'abcdef012345.1'));
    await store.reload();
    expect(store.error()).toBeFalse();
    expect(store.items().length).toBe(1);

    trending.and.rejectWith(new Error('offline'));
    await store.loadMore();
    expect(store.moreError()).toBeTrue();
    trending.calls.reset();
    await store.loadMore();
    expect(trending).not.toHaveBeenCalled();

    trending.and.resolveTo(page(['t2']));
    store.retryMore();
    await flush();
    expect(store.items().map((i) => i.$id)).toEqual(['t1', 't2']);
  });

  it('troca de sessão recarrega e descarta o que era da conta anterior', async () => {
    const anaFeed = deferred<FeedPage>();
    personal.and.returnValues(anaFeed.promise, Promise.resolve(page(['bia-1'])));
    const store = setup();

    user.set({ $id: 'bia' });
    TestBed.tick();
    await flush();
    anaFeed.resolve(page(['ana-1']));
    await flush();

    expect(personal).toHaveBeenCalledTimes(2);
    expect(store.items().map((i) => i.$id)).toEqual(['bia-1']);
  });
});
