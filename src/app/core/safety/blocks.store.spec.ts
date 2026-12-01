import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { ConnectionsRepository } from '../connections/connections.repository';
import { ConnectionsService } from '../connections/connections.service';
import { FollowStore } from '../connections/follow.store';
import { BlocksStore } from './blocks.store';
import { SafetyService } from './safety.service';

describe('BlocksStore', () => {
  const user = signal<any>({ $id: 'user-ana' });
  const profile = signal<any>({ $id: 'p-ana' });
  let safety: jasmine.SpyObj<SafetyService>;
  let connections: { revision: ReturnType<typeof signal<number>> };
  let store: BlocksStore;

  beforeEach(() => {
    user.set({ $id: 'user-ana' });
    profile.set({ $id: 'p-ana' });
    safety = jasmine.createSpyObj<SafetyService>('SafetyService', ['listBlocks', 'block', 'unblock']);
    safety.listBlocks.and.resolveTo({
      items: [{ profileId: 'p-bia', gamertag: 'bia', avatarUrl: null, blockedAt: '2026-11-01T00:00:00.000Z' }],
    });
    safety.block.and.resolveTo({ profileId: 'p-caio', blocked: true });
    safety.unblock.and.resolveTo({ profileId: 'p-bia', blocked: false });
    connections = { revision: signal(0) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { user, profile, isAuthenticated: () => !!user() } },
        { provide: SafetyService, useValue: safety },
        { provide: ConnectionsService, useValue: connections },
        { provide: ConnectionsRepository, useValue: { findUnique: jasmine.createSpy().and.resolveTo(null) } },
      ],
    });
    store = TestBed.inject(BlocksStore);
  });

  it('carrega uma vez por sessão, mesmo com chamadas simultâneas', async () => {
    await Promise.all([store.ensureLoaded(), store.ensureLoaded()]);
    await store.ensureLoaded();
    expect(safety.listBlocks).toHaveBeenCalledTimes(1);
    expect(store.isBlocked('p-bia')).toBeTrue();
    expect(store.status()).toBe('ready');
  });

  it('bloquear acrescenta o perfil e avisa as listas de conexões', async () => {
    await store.ensureLoaded();
    await store.block({ $id: 'p-caio', gamertag: 'caio' });
    expect(safety.block).toHaveBeenCalledWith('p-caio', jasmine.any(Function));
    expect(store.isBlocked('p-caio')).toBeTrue();
    expect(connections.revision()).toBe(1);
  });

  it('desbloquear tira o perfil da lista', async () => {
    await store.ensureLoaded();
    await store.unblock('p-bia');
    expect(store.isBlocked('p-bia')).toBeFalse();
    expect(store.items()).toEqual([]);
  });

  it('falha ao bloquear não marca o perfil como bloqueado', async () => {
    await store.ensureLoaded();
    safety.block.and.rejectWith(new Error('offline'));
    await expectAsync(store.block({ $id: 'p-caio', gamertag: 'caio' })).toBeRejected();
    expect(store.isBlocked('p-caio')).toBeFalse();
    expect(store.isPending('p-caio')).toBeFalse();
  });

  it('filtra autores bloqueados de leituras feitas direto na tabela', async () => {
    const rows = [
      { $id: 'c1', userProfile: { $id: 'p-bia' } },
      { $id: 'c2', userProfile: { $id: 'p-caio' } },
    ];
    const visible = await store.withoutBlocked(rows, (row) => row.userProfile.$id);
    expect(visible.map((row) => row.$id)).toEqual(['c2']);
  });

  it('troca de sessão descarta os bloqueios da sessão anterior', async () => {
    await store.ensureLoaded();
    user.set({ $id: 'user-caio' });
    TestBed.flushEffects();
    expect(store.isBlocked('p-bia')).toBeFalse();
    safety.listBlocks.and.resolveTo({ items: [] });
    await store.ensureLoaded();
    expect(safety.listBlocks).toHaveBeenCalledTimes(2);
  });

  it('visitante não consulta bloqueios', async () => {
    user.set(null);
    await store.ensureLoaded();
    expect(safety.listBlocks).not.toHaveBeenCalled();
  });

  it('o botão de seguir some para quem você bloqueou', async () => {
    const follow = TestBed.inject(FollowStore);
    TestBed.flushEffects();
    expect(follow.canFollow('p-bia')).toBeTrue();
    await store.ensureLoaded();
    expect(follow.canFollow('p-bia')).toBeFalse();
    expect(follow.canFollow('p-caio')).toBeTrue();
  });
});
