import { ListController } from './list.controller';
import { ListService } from './list.service';
import { ProfileStore } from '../userProfiles/profile.store';
import { ZereiListItemRow, ZereiListRow } from './lists.type';
import { GameRow } from '../games/game.types';
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
describe('Shared list detail loading', () => {
  it('discards a draft response after changing selection A→B→A', async () => {
    const old = deferred<ZereiListRow>();
    const current = {
      $id: 'a',
      ownerType: 'system',
      status: 'published',
      title: 'Current',
    } as ZereiListRow;
    const service = {
      getSystemList: jasmine
        .createSpy()
        .and.returnValues(
          old.promise,
          Promise.resolve({ ...current, $id: 'b' }),
          Promise.resolve(current),
        ),
      getItems: jasmine.createSpy().and.resolveTo({ rows: [], total: 0 }),
    };
    const controller = new ListController(
      {} as ProfileStore,
      service as unknown as ListService,
    );
    const first = controller.loadSystem('a');
    await controller.loadSystem('b');
    await controller.loadSystem('a');
    old.resolve({ ...current, status: 'draft', title: 'Old draft' });
    await first;
    expect(controller.list()?.title).toBe('Current');
    expect(controller.list()?.status).toBe('published');
  });
  it('does not restore a draft after leaving the page', async () => {
    const old = deferred<ZereiListRow>();
    const service = {
      getSystemList: () => old.promise,
      getItems: jasmine.createSpy().and.resolveTo({ rows: [], total: 0 }),
    };
    const controller = new ListController(
      {} as ProfileStore,
      service as unknown as ListService,
    );
    const pending = controller.loadSystem('a');
    controller.usePersonal();
    old.resolve({ $id: 'a', title: 'Old draft' } as ZereiListRow);
    await pending;
    expect(controller.list()).toBeNull();
    expect(service.getItems).not.toHaveBeenCalled();
  });
});

describe('List pagination recovery', () => {
  for (const system of [false, true]) {
    it(`preserves items during pagination and retries the same offset (${system ? 'system' : 'personal'})`, async () => {
      const firstRows = Array.from({ length: 50 }, (_, i) => ({ $id: String(i) }));
      const pending = deferred<{ rows: unknown[]; total: number }>();
      const list = { $id: 'list', slug: 'list' } as ZereiListRow;
      const service = {
        getLists: jasmine.createSpy().and.resolveTo({ rows: [list] }),
        getSystemList: jasmine.createSpy().and.resolveTo(list),
        getItems: jasmine.createSpy().and.resolveTo({ rows: firstRows, total: 51 }),
      };
      const controller = new ListController(
        { current: () => ({ fingerprint: 'owner' }) } as unknown as ProfileStore,
        service as unknown as ListService,
      );
      if (system) await controller.loadSystem('list');
      else await controller.load({ slug: 'list' });
      service.getItems.and.returnValue(pending.promise);
      const loading = controller.load({ loadMore: true });
      await Promise.resolve();
      expect(controller.loadingMore()).toBeTrue();
      expect(controller.items().length).toBe(50);
      pending.resolve({ rows: [{ $id: '50' }], total: 51 });
      await loading;
      expect(controller.items().length).toBe(51);
      expect(controller.loadingMore()).toBeFalse();
      service.getItems.and.rejectWith(new Error('Offline'));
      spyOn(console, 'error');
      await controller.load({ loadMore: true });
      expect(controller.items().length).toBe(51);
      expect(controller.list()?.$id).toBe('list');
      service.getItems.and.resolveTo({ rows: [], total: 51 });
      await controller.load({ loadMore: true });
      expect(service.getItems.calls.mostRecent().args[0].offset).toBe(51);
      expect(controller.error()).toBeUndefined();
    });
  }
});

describe('Adding a game on the list page', () => {
  const list = { $id: 'list', slug: 'list' } as ZereiListRow;
  const game = { $id: 'game', name: 'Hollow Knight' } as GameRow;
  const newItem = { $id: 'item', list: 'list', game: 'game' } as ZereiListItemRow;

  function setup(total: number) {
    const existing = { $id: 'existing' };
    const service = {
      getLists: jasmine.createSpy().and.resolveTo({ rows: [list] }),
      getItems: jasmine.createSpy().and.resolveTo({ rows: [existing], total }),
    };
    const controller = new ListController(
      { current: () => ({ fingerprint: 'owner' }) } as unknown as ProfileStore,
      service as unknown as ListService,
    );
    return { controller, service, existing };
  }

  it('appends the saved game and updates the count when all items are loaded', async () => {
    const { controller, existing } = setup(1);
    await controller.load({ slug: 'list' });

    controller.recordAddedItem({ ...list, itemCount: 2 }, newItem, game);

    expect(controller.items().map((item) => item.$id)).toEqual([existing.$id, newItem.$id]);
    expect(controller.items()[1].game).toBe(game);
    expect(controller.list()?.itemCount).toBe(2);
    expect(controller.totalItems()).toBe(2);
    expect(controller.hasMore()).toBeFalse();
  });

  it('preserves the next page offset when there are earlier items to load', async () => {
    const { controller, service, existing } = setup(2);
    await controller.load({ slug: 'list' });

    controller.recordAddedItem({ ...list, itemCount: 3 }, newItem, game);

    expect(controller.items().map((item) => item.$id)).toEqual([existing.$id]);
    expect(controller.totalItems()).toBe(3);
    service.getItems.and.resolveTo({ rows: [{ $id: 'earlier' }, { ...newItem, game }], total: 3 });
    await controller.load({ loadMore: true });
    expect(service.getItems.calls.mostRecent().args[0]).toEqual({ listId: 'list', offset: 1 });
    expect(controller.items().map((item) => item.$id)).toEqual(['existing', 'earlier', 'item']);
  });
});
