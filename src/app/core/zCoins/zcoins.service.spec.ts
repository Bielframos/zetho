import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../auth/auth.store';
import { NotificationStore } from '../system/notifications/notification.store';
import { ZCoinsService } from './zcoins.service';

describe('ZCoinsService (pedidos de recompensa)', () => {
  let fetchSpy: jasmine.Spy;
  let auth: {
    profile: jasmine.Spy;
    getJwt: jasmine.Spy;
    setZcoinBalance: jasmine.Spy;
  };
  let toast: { show: jasmine.Spy };

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  beforeEach(() => {
    auth = {
      profile: jasmine.createSpy().and.returnValue({ userId: 'u1' }),
      getJwt: jasmine.createSpy().and.resolveTo('jwt'),
      setZcoinBalance: jasmine.createSpy(),
    };
    toast = { show: jasmine.createSpy() };
    fetchSpy = spyOn(globalThis, 'fetch');
    TestBed.configureTestingModule({
      providers: [
        ZCoinsService,
        { provide: AuthStore, useValue: auth },
        { provide: NotificationStore, useValue: toast },
      ],
    });
  });

  it('envia o item que gerou a recompensa e atualiza o saldo', async () => {
    fetchSpy.and.resolveTo(
      json(201, {
        userId: 'u1',
        type: 'input',
        reason: 'create_list',
        amount: 2,
        balance: 12,
        credited: true,
      }),
    );
    const service = TestBed.inject(ZCoinsService);

    await service.applyInput('create_list', 'list-1');

    const [, init] = fetchSpy.calls.mostRecent().args as [URL, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      reason: 'create_list',
      targetId: 'list-1',
    });
    expect(auth.setZcoinBalance).toHaveBeenCalledWith(12);
    expect(toast.show).toHaveBeenCalledTimes(1);
  });

  it('não pede recompensa de item sem identificação', async () => {
    const service = TestBed.inject(ZCoinsService);

    await expectAsync(
      service.applyInput('add_game_to_list', undefined),
    ).toBeResolvedTo(null);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ignora em silêncio repetição e teto diário (409)', async () => {
    fetchSpy.and.callFake(async () =>
      json(409, { message: 'Recompensa já concedida para este item' }),
    );
    const service = TestBed.inject(ZCoinsService);

    await expectAsync(service.applyInput('engaged', 'c1')).toBeResolvedTo(null);
    await expectAsync(service.recordDailyLogin()).toBeResolvedTo(null);
    expect(toast.show).not.toHaveBeenCalled();
    expect(auth.setZcoinBalance).not.toHaveBeenCalled();
  });

  it('login diário continua sem item', async () => {
    fetchSpy.and.resolveTo(
      json(201, { reason: 'daily_login', amount: 5, balance: 5 }),
    );
    const service = TestBed.inject(ZCoinsService);

    await service.recordDailyLogin();

    const [, init] = fetchSpy.calls.mostRecent().args as [URL, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ reason: 'daily_login' });
  });
});

describe('ZCoinsService (regras e extrato)', () => {
  let fetchSpy: jasmine.Spy;

  beforeEach(() => {
    fetchSpy = spyOn(globalThis, 'fetch');
    TestBed.configureTestingModule({
      providers: [
        ZCoinsService,
        {
          provide: AuthStore,
          useValue: {
            profile: () => ({ userId: 'u1' }),
            getJwt: () => Promise.resolve('jwt'),
          },
        },
        { provide: NotificationStore, useValue: { show: () => undefined } },
      ],
    });
  });

  it('reaproveita as regras e tenta de novo depois de uma falha', async () => {
    fetchSpy.and.returnValues(
      Promise.resolve(new Response('{}', { status: 503 })),
      Promise.resolve(
        new Response(
          JSON.stringify({ rules: [{ reason: 'friend_joined', amount: 30 }] }),
          { status: 200 },
        ),
      ),
    );
    const service = TestBed.inject(ZCoinsService);

    await expectAsync(service.getEarningRules()).toBeRejected();
    const rules = await service.getEarningRules();
    await service.getEarningRules();

    expect(rules[0].amount).toBe(30);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('pede o extrato autenticado com cursor', async () => {
    fetchSpy.and.resolveTo(
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    );
    const service = TestBed.inject(ZCoinsService);

    await service.getStatement({ limit: 20, cursor: 'abc' });

    const [url, init] = fetchSpy.calls.mostRecent().args as [URL, RequestInit];
    expect(String(url)).toContain('zcoins/me/transactions?limit=20&cursor=abc');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jwt');
  });
});
