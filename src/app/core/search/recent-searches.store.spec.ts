import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import {
  RECENT_SEARCHES_LIMIT,
  RecentSearchesStore,
} from './recent-searches.store';

describe('RecentSearchesStore', () => {
  const user = signal<{ $id: string } | null>(null);

  function setup(platform: 'browser' | 'server' = 'browser') {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: platform },
        { provide: AuthStore, useValue: { user } },
      ],
    });
    return TestBed.inject(RecentSearchesStore);
  }

  beforeEach(() => {
    user.set(null);
    Object.keys(localStorage)
      .filter((key) => key.startsWith('zetho:recent-searches:'))
      .forEach((key) => localStorage.removeItem(key));
  });

  it('guarda a busca mais recente primeiro, sem repetir variações de caixa e acento', () => {
    const store = setup();
    store.record('Zelda');
    store.record('  hollow   knight ');
    store.record('zélda');

    expect(store.items()).toEqual(['zélda', 'hollow knight']);
  });

  it('ignora termos curtos demais para buscar', () => {
    const store = setup();
    store.record('ab');
    store.record('   ');
    expect(store.items()).toEqual([]);
  });

  it(`mantém no máximo ${RECENT_SEARCHES_LIMIT} buscas`, () => {
    const store = setup();
    for (let i = 0; i < RECENT_SEARCHES_LIMIT + 3; i++) store.record(`jogo ${i}`);

    expect(store.items().length).toBe(RECENT_SEARCHES_LIMIT);
    expect(store.items()[0]).toBe(`jogo ${RECENT_SEARCHES_LIMIT + 2}`);
  });

  it('remove uma busca e limpa todas', () => {
    const store = setup();
    store.record('Celeste');
    store.record('Hades');
    store.remove('celeste');
    expect(store.items()).toEqual(['Hades']);

    store.clear();
    expect(store.items()).toEqual([]);
    expect(localStorage.getItem('zetho:recent-searches:visitante')).toBeNull();
  });

  it('separa o histórico por conta no mesmo aparelho', () => {
    const store = setup();
    user.set({ $id: 'ana' });
    store.record('Celeste');
    user.set({ $id: 'bia' });
    expect(store.items()).toEqual([]);
    store.record('Hades');
    user.set({ $id: 'ana' });
    expect(store.items()).toEqual(['Celeste']);
  });

  it('descarta conteúdo corrompido no storage', () => {
    localStorage.setItem('zetho:recent-searches:visitante', '{oops');
    expect(setup().items()).toEqual([]);
  });

  it('no servidor não lê nem grava storage', () => {
    localStorage.setItem(
      'zetho:recent-searches:visitante',
      JSON.stringify(['Celeste']),
    );
    const getItem = spyOn(Storage.prototype, 'getItem').and.callThrough();
    const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const store = setup('server');

    store.record('Hades');
    expect(store.items()).toEqual([]);
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});
