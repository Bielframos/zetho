import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../../auth/auth.store';
import { NotificationStore } from '../../../../system/notifications/notification.store';
import { ZCoinsService } from '../../../../zCoins/zcoins.service';
import { AppProfileInviteCard } from './profile-invite-card';

describe('AppProfileInviteCard', () => {
  const render = async (rules: Promise<unknown>) => {
    TestBed.configureTestingModule({
      imports: [AppProfileInviteCard],
      providers: [
        {
          provide: AuthStore,
          useValue: { profile: () => ({ inviteCode: 'ABC123' }) },
        },
        { provide: NotificationStore, useValue: { show: () => undefined } },
        {
          provide: ZCoinsService,
          useValue: { getEarningRules: () => rules },
        },
      ],
    });
    const fixture = TestBed.createComponent(AppProfileInviteCard);
    fixture.detectChanges();
    await fixture.whenStable();
    await rules.catch(() => undefined);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="invite-reward"]',
    )?.textContent;
  };

  it('diz quanto o convite rende, com o valor das regras de pagamento', async () => {
    const text = await render(
      Promise.resolve([{ reason: 'friend_joined', amount: 30 }]),
    );
    expect(text).toContain('+30 Z-Coins');
  });

  it('continua mencionando a recompensa quando as regras não carregam', async () => {
    const text = await render(Promise.reject(new Error('fora do ar')));
    expect(text).toContain('ganha Z-Coins');
  });
});
