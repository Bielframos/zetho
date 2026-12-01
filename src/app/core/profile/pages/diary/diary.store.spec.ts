import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../auth/auth.store';
import { ProfileStore } from '../../../userProfiles/profile.store';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { DiaryRow } from '../../../zEntries/zEntries.types';
import { diaryMonthLabel, ProfileDiaryStore } from './diary.store';

describe('ProfileDiaryStore', () => {
  const row = (id: string, monthKey: string): DiaryRow =>
    ({
      $id: id,
      gameId: id,
      status: 'completed',
      kind: 'completed',
      date: monthKey === 'unknown' ? null : `${monthKey}-10`,
      dateSource: 'finished',
      monthKey,
      game: { $id: id, name: id, slug: id, releaseYear: null, coverUrl: null },
    }) as DiaryRow;
  let current: ReturnType<typeof signal<any>>;
  let viewer: ReturnType<typeof signal<any>>;
  let getDiary: jasmine.Spy;
  let getOwnNotes: jasmine.Spy;

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        ProfileDiaryStore,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: ProfileStore, useValue: { current } },
        { provide: AuthStore, useValue: { profile: viewer } },
        { provide: ZEntryService, useValue: { getDiary, getOwnNotes } },
      ],
    });
    const store = TestBed.inject(ProfileDiaryStore);
    TestBed.tick();
    return store;
  }
  const settle = () => new Promise((done) => setTimeout(done));

  beforeEach(() => {
    current = signal({ $id: 'p1', fingerprint: 'owner', gamertag: 'ana' });
    viewer = signal({ fingerprint: 'owner' });
    getDiary = jasmine.createSpy('getDiary').and.returnValues(
      Promise.resolve({ rows: [row('a', '2026-05'), row('b', '2026-04')], total: 3 }),
      Promise.resolve({ rows: [row('c', '2026-04')], total: 3 }),
    );
    getOwnNotes = jasmine
      .createSpy('getOwnNotes')
      .and.callFake(async (ids: string[]) =>
        Object.fromEntries(ids.map((id) => [id, `nota ${id}`])),
      );
  });

  it('groups by month across pages and stops when everything is loaded', async () => {
    const store = setup();
    await settle();
    expect(getDiary).toHaveBeenCalledWith('owner', { pageSize: 30, offset: 0 });
    expect(store.hasMore()).toBeTrue();
    await store.loadMore();
    expect(getDiary.calls.mostRecent().args[1]).toEqual({ pageSize: 30, offset: 2 });
    expect(store.groups().map((g) => [g.key, g.rows.map((r) => r.$id)])).toEqual([
      ['2026-05', ['a']],
      ['2026-04', ['b', 'c']],
    ]);
    expect(store.hasMore()).toBeFalse();
    await store.loadMore();
    expect(getDiary).toHaveBeenCalledTimes(2);
  });

  it('loads personal notes only for the profile owner', async () => {
    const store = setup();
    await settle();
    await settle();
    expect(getOwnNotes).toHaveBeenCalledWith(['a', 'b']);
    expect(store.notes()).toEqual({ a: 'nota a', b: 'nota b' });
  });

  it('never asks for notes on someone else’s diary', async () => {
    viewer.set({ fingerprint: 'visitor' });
    const store = setup();
    await settle();
    await settle();
    expect(store.isOwner()).toBeFalse();
    expect(getOwnNotes).not.toHaveBeenCalled();
    expect(store.notes()).toEqual({});
  });

  it('discards notes that arrive after the viewer changed', async () => {
    let resolveNotes!: (value: Record<string, string>) => void;
    getOwnNotes.and.returnValue(new Promise((done) => (resolveNotes = done)));
    const store = setup();
    await settle();
    viewer.set({ fingerprint: 'visitor' });
    TestBed.tick();
    resolveNotes({ a: 'segredo' });
    await settle();
    expect(store.notes()).toEqual({});
  });

  it('ignores a stale page after switching profiles (A → B)', async () => {
    let resolveA!: (value: unknown) => void;
    getDiary.and.returnValues(
      new Promise((done) => (resolveA = done)),
      Promise.resolve({ rows: [row('b1', '2026-01')], total: 1 }),
    );
    const store = setup();
    current.set({ $id: 'p2', fingerprint: 'other', gamertag: 'bia' });
    TestBed.tick();
    await settle();
    resolveA({ rows: [row('a1', '2026-02')], total: 1 });
    await settle();
    expect(store.rows().map((r) => r.$id)).toEqual(['b1']);
  });

  it('exposes load errors and retries', async () => {
    getDiary.and.returnValues(
      Promise.reject(new Error('offline')),
      Promise.resolve({ rows: [], total: 0 }),
    );
    const store = setup();
    await settle();
    expect(store.error()).toBeTrue();
    await store.loadMore();
    expect(store.error()).toBeFalse();
    expect(store.loaded()).toBeTrue();
    expect(store.rows()).toEqual([]);
  });

  it('labels months in Portuguese and unknown dates', () => {
    expect(diaryMonthLabel('2026-03')).toBe('Março de 2026');
    expect(diaryMonthLabel('unknown')).toBe('Sem data');
  });
});
