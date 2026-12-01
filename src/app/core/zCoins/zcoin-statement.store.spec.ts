import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { ZCoinStatementStore } from './zcoin-statement.store';
import { ZCoinsService } from './zcoins.service';
import { ZCoinStatementItem, ZCoinStatementPage } from './zcoins.types';

const item = (id: string, amount = 1): ZCoinStatementItem => ({
  id,
  amount,
  type: amount < 0 ? 'output' : 'input',
  reason: 'create_list',
  label: 'Criou uma lista',
  createdAt: '2026-11-30T12:00:00.000Z',
});

describe('ZCoinStatementStore', () => {
  let profile: ReturnType<typeof signal<{ userId: string } | null>>;
  let getStatement: jasmine.Spy;
  let store: ZCoinStatementStore;

  const deferred = () => {
    let resolve!: (page: ZCoinStatementPage) => void;
    const promise = new Promise<ZCoinStatementPage>((r) => (resolve = r));
    return { promise, resolve };
  };

  beforeEach(() => {
    profile = signal<{ userId: string } | null>({ userId: 'a' });
    getStatement = jasmine.createSpy('getStatement');
    TestBed.configureTestingModule({
      providers: [
        ZCoinStatementStore,
        { provide: AuthStore, useValue: { profile } },
        { provide: ZCoinsService, useValue: { getStatement } },
      ],
    });
    store = TestBed.inject(ZCoinStatementStore);
  });

  it('pagina sem duplicar itens e para quando não há mais páginas', async () => {
    getStatement.and.returnValues(
      Promise.resolve({ items: [item('3'), item('2')], nextCursor: '2' }),
      Promise.resolve({ items: [item('2'), item('1')], nextCursor: null }),
    );

    await store.load();
    expect(store.hasMore()).toBeTrue();
    await store.loadMore();

    expect(store.items().map((i) => i.id)).toEqual(['3', '2', '1']);
    expect(store.hasMore()).toBeFalse();
    expect(getStatement.calls.argsFor(1)[0]).toEqual({ limit: 20, cursor: '2' });
  });

  it('descarta respostas atrasadas ao trocar de sessão (A → B → A)', async () => {
    const firstA = deferred();
    const b = deferred();
    const secondA = deferred();
    getStatement.and.returnValues(firstA.promise, b.promise, secondA.promise);

    const loadA = store.load();
    profile.set({ userId: 'b' });
    const loadB = store.load();
    profile.set({ userId: 'a' });
    const loadA2 = store.load();

    secondA.resolve({ items: [item('a-novo')], nextCursor: null });
    await loadA2;
    b.resolve({ items: [item('b')], nextCursor: null });
    firstA.resolve({ items: [item('a-velho')], nextCursor: 'x' });
    await Promise.all([loadA, loadB]);

    expect(store.items().map((i) => i.id)).toEqual(['a-novo']);
    expect(store.hasMore()).toBeFalse();
    expect(store.loading()).toBeFalse();
  });

  it('limpa o extrato ao sair da conta', async () => {
    getStatement.and.resolveTo({ items: [item('1')], nextCursor: null });
    await store.load();
    profile.set(null);
    await store.load();

    expect(store.items()).toEqual([]);
  });

  it('mostra erro e permite tentar de novo', async () => {
    getStatement.and.returnValues(
      Promise.reject(new Error('falhou')),
      Promise.resolve({ items: [item('1')], nextCursor: null }),
    );

    await store.load();
    expect(store.error()).toBe('Não foi possível carregar o extrato.');
    await store.load();
    expect(store.error()).toBeNull();
    expect(store.items().length).toBe(1);
  });
});
