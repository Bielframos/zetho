import { TestBed } from '@angular/core/testing';
import { SocialApi } from '../../shared/infra/social-api';
import { AchievementsService, BadgeShowcaseStore } from './achievements.service';

describe('BadgeShowcaseStore', () => {
  let api: { requestPublic: jasmine.Spy; request: jasmine.Spy };

  beforeEach(() => {
    api = {
      requestPublic: jasmine.createSpy('requestPublic'),
      request: jasmine.createSpy('request'),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: SocialApi, useValue: api }],
    });
  });

  it('usa nomes locais quando a API ainda não devolve os itens da vitrine', async () => {
    api.requestPublic.and.resolveTo({ profileId: 'p1', badges: ['reviews_5'] });
    const items = await TestBed.inject(AchievementsService).getShowcase('p1');

    expect(items).toEqual([
      jasmine.objectContaining({ id: 'reviews_5', name: 'Crítico Ativo' }),
    ]);
  });

  it('uma carga atrasada não sobrescreve a vitrine recém-salva', async () => {
    let resolveLoad!: (value: unknown) => void;
    api.requestPublic.and.returnValue(
      new Promise((resolve) => (resolveLoad = resolve)),
    );
    api.request.and.resolveTo({
      profileId: 'p1',
      badges: ['soulslike_3'],
      items: [
        {
          id: 'soulslike_3',
          name: 'Desbravador de Soulslike',
          description: '',
          unlockedAt: null,
          number: null,
        },
      ],
    });
    const store = TestBed.inject(BadgeShowcaseStore);

    const load = store.load('p1');
    await store.save('p1', ['soulslike_3']);
    resolveLoad({ profileId: 'p1', badges: [], items: [] });
    await load;

    expect(store.items('p1')?.map((item) => item.id)).toEqual(['soulslike_3']);
    expect(api.request).toHaveBeenCalledWith(
      'achievements/p1/showcase',
      'PUT',
      { badges: ['soulslike_3'] },
    );
  });

  it('não marca como carregada uma vitrine que falhou', async () => {
    api.requestPublic.and.returnValues(
      Promise.reject(new Error('fora do ar')),
      Promise.resolve({ profileId: 'p1', badges: [], items: [] }),
    );
    const store = TestBed.inject(BadgeShowcaseStore);

    await store.load('p1');
    expect(store.items('p1')).toBeUndefined();
    await store.load('p1');
    expect(store.items('p1')).toEqual([]);
  });
});
