import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ZCoinsService } from '../../../zCoins/zcoins.service';
import { ThemesService } from '../../../themes/themes.service';
import { UserProfileService } from '../../../userProfiles/userProfile.service';
import { NotificationPreferencesSection } from '../../../system/notifications/preferences/notification-preferences';
import { AppProfileInviteCard } from '../../../profile/pages/profile/modules/profile-invite-card';
import { EmailConfirmationNotice } from '../../components/email-confirmation-notice';
import { AuthStore } from '../../auth.store';
import { AccountPage } from './account';
import { BlockedProfiles } from './blocked-profiles';
import { ConnectedApps } from './connected-apps';
import { ProfileSharing } from './profile-sharing';

@Component({ selector: 'app-notification-preferences', template: 'prefs' })
class PrefsStub {}
@Component({ selector: 'app-connected-apps', template: 'apps' })
class ConnectedAppsStub {}
@Component({ selector: 'app-blocked-profiles', template: 'blocked' })
class BlockedStub {}
@Component({ selector: 'app-profile-sharing', template: 'sharing' })
class SharingStub {}
@Component({ selector: 'app-profile-invite-card', template: 'invite' })
class InviteStub {}
@Component({ selector: 'app-email-confirmation-notice', template: '' })
class NoticeStub {}

describe('Minha conta em abas', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  const profile = signal<any>({ gamertag: 'pessoa', unlockedThemes: ['t1'] });
  const equipTheme = jasmine.createSpy('equipTheme').and.resolveTo();
  const unequipTheme = jasmine.createSpy('unequipTheme').and.resolveTo();
  const setActiveTheme = jasmine.createSpy('setActiveTheme');

  const tabs = () =>
    Array.from<HTMLElement>(
      harness.routeNativeElement!.querySelectorAll('[role="tab"]'),
    );
  const selected = () =>
    tabs().find((tab) => tab.getAttribute('aria-selected') === 'true')
      ?.textContent?.trim();
  const panel = () =>
    harness.routeNativeElement!.querySelector('[role="tabpanel"]')!;

  beforeEach(async () => {
    profile.set({ gamertag: 'pessoa', unlockedThemes: ['t1'] });
    equipTheme.calls.reset();
    unequipTheme.calls.reset();
    setActiveTheme.calls.reset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'minha-conta', component: AccountPage }]),
        {
          provide: AuthStore,
          useValue: {
            user: signal({ $id: 'u', name: 'Pessoa', email: 'a@b.c' }),
            profile,
            setActiveTheme,
            avatarUrl: signal(''),
            isAuthenticated: signal(true),
          },
        },
        { provide: UserProfileService, useValue: {} },
        {
          provide: ThemesService,
          useValue: {
            listThemes: async () => [{ $id: 't1', name: 'Tema Um' }],
            equipTheme,
            unequipTheme,
          },
        },
        { provide: ZCoinsService, useValue: { getEarningRules: async () => [] } },
      ],
    });
    TestBed.overrideComponent(AccountPage, {
      remove: {
        imports: [
          NotificationPreferencesSection,
          BlockedProfiles,
          ConnectedApps,
          ProfileSharing,
          AppProfileInviteCard,
          EmailConfirmationNotice,
        ],
      },
      add: {
        imports: [PrefsStub, ConnectedAppsStub, BlockedStub, SharingStub, InviteStub, NoticeStub],
      },
    });
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  it('abre em Perfil quando não há aba na URL', async () => {
    await harness.navigateByUrl('/minha-conta');
    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual([
      'Perfil',
      'Aparência',
      'Conta',
      'Notificações',
      'Privacidade',
      'Convites',
    ]);
    expect(selected()).toBe('Perfil');
    expect(panel().textContent).toContain('Foto de perfil');
  });

  it('abre a aba indicada em ?aba= e mostra só o conteúdo dela', async () => {
    await harness.navigateByUrl('/minha-conta?aba=privacidade');
    expect(selected()).toBe('Privacidade');
    expect(panel().textContent).toContain('sharing');
    expect(panel().textContent).toContain('blocked');
    expect(panel().textContent).not.toContain('Foto de perfil');
  });

  it('volta para Perfil quando a aba é inválida', async () => {
    await harness.navigateByUrl('/minha-conta?aba=nada');
    expect(selected()).toBe('Perfil');
  });

  it('troca de aba pelo clique, grava na URL e o voltar do navegador restaura a anterior', async () => {
    await harness.navigateByUrl('/minha-conta');
    tabs()[5].click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe('/minha-conta?aba=convites');
    expect(selected()).toBe('Convites');
    expect(panel().textContent).toContain('invite');

    tabs()[0].click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe('/minha-conta');
    expect(selected()).toBe('Perfil');
  });

  it('navega pelas abas com as setas, Home e End', async () => {
    await harness.navigateByUrl('/minha-conta?aba=conta');
    const list = harness.routeNativeElement!.querySelector('[role="tablist"]')!;
    const press = async (key: string) => {
      list.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await press('ArrowRight');
    expect(selected()).toBe('Notificações');
    await press('End');
    expect(selected()).toBe('Convites');
    await press('ArrowRight');
    expect(selected()).toBe('Perfil');
    await press('ArrowLeft');
    expect(selected()).toBe('Convites');
    await press('Home');
    expect(selected()).toBe('Perfil');
    const withFocus = tabs().filter((tab) => tab.tabIndex === 0);
    expect(withFocus.length).toBe(1);
  });

  it('atalho antigo #account-email abre a aba Conta', async () => {
    await harness.navigateByUrl('/minha-conta#account-email');
    expect(selected()).toBe('Conta');
    expect(panel().textContent).toContain('Excluir minha conta');
  });

  describe('Aparência', () => {
    const tiles = () =>
      Array.from<HTMLElement>(
        harness.routeNativeElement!.querySelectorAll('[aria-pressed]'),
      );
    const open = async () => {
      await harness.navigateByUrl('/minha-conta?aba=aparencia');
      await harness.fixture.whenStable();
      harness.detectChanges();
    };

    it('não tem título e marca o Padrão quando nenhum tema está equipado', async () => {
      await open();
      expect(panel().querySelector('h2')).toBeNull();
      const [padrao, tema] = tiles();
      expect(padrao.textContent).toContain('Padrão');
      expect(padrao.getAttribute('aria-pressed')).toBe('true');
      expect(padrao.textContent).toContain('Ativo');
      expect(tema.textContent).toContain('Tema Um');
      expect(tema.getAttribute('aria-pressed')).toBe('false');
    });

    it('marca o tema equipado com o selo Ativo e equipa ao clicar', async () => {
      profile.set({ gamertag: 'pessoa', unlockedThemes: ['t1'], activeThemeId: 't1' });
      await open();
      const [padrao, tema] = tiles();
      expect(padrao.getAttribute('aria-pressed')).toBe('false');
      expect(tema.getAttribute('aria-pressed')).toBe('true');
      expect(tema.textContent).toContain('Ativo');
      padrao.click();
      expect(unequipTheme).toHaveBeenCalled();
      tema.click();
      expect(equipTheme).toHaveBeenCalledWith('t1');
    });

    it('sem temas desbloqueados mostra o Padrão e o convite para a Z Shop', async () => {
      profile.set({ gamertag: 'pessoa', unlockedThemes: [] });
      await open();
      expect(tiles().length).toBe(1);
      expect(panel().textContent).toContain('Nenhum tema desbloqueado');
      expect(panel().querySelector('a')?.getAttribute('href')).toBe('/loja');
    });
  });

  describe('Conta', () => {
    it('mostra a Zona de risco como seção de perigo, sem título interno repetido', async () => {
      await harness.navigateByUrl('/minha-conta?aba=conta');
      const h2 = panel().querySelector('h2')!;
      expect(h2.textContent).toContain('Zona de risco');
      expect(h2.classList).toContain('text-danger');
      expect(panel().querySelector('h3')).toBeNull();
      expect(panel().querySelector('.ui-destructive-btn')?.textContent).toContain(
        'Excluir minha conta',
      );
    });
  });
});
