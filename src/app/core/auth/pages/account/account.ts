import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EmailConfirmationNotice } from '../../components/email-confirmation-notice';
import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import { ProfileSharing } from './profile-sharing';
import { BlockedProfiles } from './blocked-profiles';
import { ConnectedApps } from './connected-apps';
import { NotificationPreferencesSection } from '../../../system/notifications/preferences/notification-preferences';
import { CommonModule } from '@angular/common';
import { OnInit } from '@angular/core';
import {
  Component,
  afterNextRender,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UiInput } from '../../../../shared/ui/input/input';
import { UiLoading } from '../../../../shared/ui/loading';
import { UiSectionHeader } from '../../../../shared/ui/section-header';
import { UiTab, UiTabs } from '../../../../shared/ui/tabs';
import { UiModal } from '../../../../shared/ui/modal/modal';
import { AppProfileInviteCard } from '../../../profile/pages/profile/modules/profile-invite-card';
import {
  changedValidator,
  gamertagAsyncValidator,
  gamertagFormatValidator,
  nameValidator,
} from '../../../../utils/validators';
import { UserProfileService } from '../../../userProfiles/userProfile.service';
import { AuthStore } from '../../auth.store';
import { ThemesService } from '../../../themes/themes.service';
import { ProfileTheme } from '../../../themes/themes.types';
import { getThemeMediaUrl } from '../../../themes/theme-media';

import { toSignal } from '@angular/core/rxjs-interop';

export type AccountTab =
  | 'perfil'
  | 'aparencia'
  | 'conta'
  | 'notificacoes'
  | 'privacidade'
  | 'convites';

const ACCOUNT_TABS: UiTab[] = [
  { id: 'perfil', label: 'Perfil' },
  { id: 'aparencia', label: 'Aparência' },
  { id: 'conta', label: 'Conta' },
  { id: 'notificacoes', label: 'Notificações' },
  { id: 'privacidade', label: 'Privacidade' },
  { id: 'convites', label: 'Convites' },
];

@Component({
  selector: 'app-account',
  standalone: true,
  imports: [
    EmailConfirmationNotice,
    CommonModule,
    UiFounderBadge,
    ProfileSharing,
    BlockedProfiles,
    ConnectedApps,
    NotificationPreferencesSection,
    UiInput,
    ReactiveFormsModule,
    UiModal,
    AppProfileInviteCard,
    UiLoading,
    RouterLink,
    UiTabs,
    UiSectionHeader,
  ],
  templateUrl: './account.html',
})
export class AccountPage {
  private readonly route = inject(ActivatedRoute);

  readonly tabs = ACCOUNT_TABS;

  /** Aba ativa; vem de `?aba=` e cai em Perfil quando falta ou é inválida. */
  readonly activeTab = signal<AccountTab>('perfil');

  /** Troca de aba atualizando a URL (cada troca vira uma entrada do histórico). */
  selectTab(id: string) {
    const tab = this.toTab(id);
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: tab === 'perfil' ? null : tab },
      queryParamsHandling: 'merge',
    });
  }

  private toTab(id: string | null): AccountTab {
    return (this.tabs.find((tab) => tab.id === id)?.id as AccountTab) ?? 'perfil';
  }

  /** Angular `Router` usado para navegação quando não autenticado */
  private readonly router: Router = inject(Router);

  /** Serviço para validações assíncronas relacionadas ao perfil */
  private readonly userProfileService: UserProfileService =
    inject(UserProfileService);

  /** Estado centralizado de autenticação e perfil do usuário */
  authStore: AuthStore = inject(AuthStore);

  themesService = inject(ThemesService);
  unlockedThemes = signal<ProfileTheme[]>([]);
  activeThemeId = computed(() => this.authStore.profile()?.activeThemeId);
  isThemesLoading = signal(true);

  async loadThemes(profile: any) {
    if (
      !profile ||
      !profile.unlockedThemes ||
      profile.unlockedThemes.length === 0
    ) {
      this.unlockedThemes.set([]);
      this.isThemesLoading.set(false);
      return;
    }
    try {
      const allThemes = await this.themesService.listThemes();
      const myThemes = allThemes.filter((t) =>
        profile.unlockedThemes!.includes(t.$id),
      );
      this.unlockedThemes.set(myThemes);
    } catch (e) {
      console.error(e);
    } finally {
      this.isThemesLoading.set(false);
    }
  }

  async equipTheme(themeId: string | null) {
    try {
      if (themeId) {
        await this.themesService.equipTheme(themeId);
      } else {
        await this.themesService.unequipTheme();
      }
      this.authStore.setActiveTheme(themeId);
    } catch (e) {
      console.error(e);
    }
  }

  getMediaUrl(imageId: string) {
    return getThemeMediaUrl(imageId);
  }

  /** Estado da exibição da caixa de dialogo de verificação de identidade */
  dialogType = signal<'email' | 'profileDeletion'>('email');

  dialogState = computed(() => {
    if (this.dialogType() === 'email')
      return {
        title: 'Confirme sua senha',
        actionLabel: 'Salvar e-mail',
        destructive: false,
        action: (event: any) => this.changeEmail(event),
      };
    else
      return {
        title: 'Excluir sua conta?',
        actionLabel: 'Excluir minha conta',
        destructive: true,
        action: (event: any) => this.deleteProfile(event),
      };
  });

  dialogIsOpen = signal(false);

  openDialog(type: 'email' | 'profileDeletion') {
    this.dialogIsOpen.set(true);
    this.dialogType.set(type);
  }

  /** Retorna validadores para o campo `name`. Inclui verificação de mudança. */
  private getNameValidators() {
    return [
      Validators.required,
      nameValidator,
      changedValidator(this.authStore.user()?.name),
    ];
  }

  /** Retorna validadores para o campo `gamertag`. */
  private getGamertagValidators() {
    return [
      Validators.required,
      Validators.minLength(3),
      changedValidator(this.authStore.profile()?.gamertag),
      gamertagFormatValidator,
    ];
  }

  /** Referência ao input de arquivo de avatar (template `#profilePicInput`) */
  profilePicInput: any = viewChild('profilePicInput');

  /** URL temporária do avatar selecionado (DataURL ou null) */
  profilePicUrl = signal<string | ArrayBuffer | null>(
    this.authStore.avatarUrl(),
  );

  /** Estado local do arquivo da foto de perfil */
  profilePicFile = signal<File | null>(null);

  /**
   * Lida com a seleção de arquivo para imagem de perfil.
   * Converte o arquivo em DataURL e atualiza `profilePicUrl`.
   */
  onSelectProfilePic(event: any) {
    const file = event?.target?.files?.[0];
    if (!file) return;

    this.profilePicFile.set(file);
    const reader = new FileReader();
    reader.onload = () => this.profilePicUrl.set(reader.result);
    reader.readAsDataURL(file);
  }

  /**
   * Lida com a atualização da foto do perfil
   */
  saveProfilePic() {
    const file = this.profilePicFile();
    if (file == null) return;
    this.authStore.updateProfilePic(file);

    // Limpa o estado local
    this.profilePicFile.set(null);
  }

  /** Controle do formulário do nome (não-nulo). */
  name = new FormControl<string>(this.authStore.user()?.name ?? '', {
    nonNullable: true,
    validators: this.getNameValidators(),
  });

  /** Controle do formulário da gamertag com validador assíncrono. */
  gamertag = new FormControl<string>(this.authStore.profile()?.gamertag ?? '', {
    nonNullable: true,
    validators: this.getGamertagValidators(),
    asyncValidators: [gamertagAsyncValidator(this.userProfileService)],
    updateOn: 'blur',
  });

  /** Controle do formulário da bio de um usuário */
  bio = new FormControl(this.authStore.profile()?.bio ?? '', {
    nonNullable: true,
    validators: [
      Validators.minLength(3),
      Validators.maxLength(350),
      changedValidator(this.authStore.profile()?.bio || ''),
    ],
  });

  // O contador parte da bio já salva, não de vazio.
  private bioValue = toSignal(this.bio.valueChanges, {
    initialValue: this.bio.value,
  });

  readonly bioCharsCount = computed(() => {
    return this.bioValue().length;
  });

  /** Controle do perfil social */
  social = new FormGroup({
    steam: new FormControl(this.authStore.profile()?.socialSteam ?? '', {
      nonNullable: true,
    }),
    xbox: new FormControl(this.authStore.profile()?.socialXbox ?? '', {
      nonNullable: true,
    }),
    psn: new FormControl(this.authStore.profile()?.socialPsn ?? '', {
      nonNullable: true,
    }),
  });

  /** Controle do formulário do e-mail do usuário. */
  email = new FormControl<string>(this.authStore.user()?.email ?? '', {
    nonNullable: true,
    validators: [
      Validators.required,
      changedValidator(this.authStore.user()?.email),
    ],
  });

  /** Controle do modal de confirmação de identidade do usuário. */
  password = new FormControl<string>('', {
    nonNullable: true,
    validators: [Validators.required],
  });

  /**
   * Atualiza o nome do usuário no `AuthStore` e refaz a validação local.
   */
  async updateName() {
    try {
      await this.authStore.updateName(this.name.value);
      this.name.setValidators(this.getNameValidators());
      this.name.updateValueAndValidity();
    } catch {}
  }

  /**
   * Atualiza a gamertag do usuário e revalida o controle.
   */
  async updateGamertag() {
    try {
      await this.authStore.updateGamertag(this.gamertag.value);
      this.gamertag.setValidators(this.getGamertagValidators());
      this.gamertag.updateValueAndValidity();
    } catch (e) {}
  }

  /**
   * Atualiza a bio do usuário
   */
  async updateBio() {
    try {
      await this.authStore.updateProfile({ bio: this.bio.value });
      this.bio.setValidators(this.bio.validator);
      this.bio.updateValueAndValidity();
    } catch (e) {}
  }

  /**
   * Atualiza o perfil social
   */
  async updateSocial() {
    try {
      await this.authStore.updateProfile({
        socialSteam: this.social.controls.steam.value,
        socialXbox: this.social.controls.xbox.value,
        socialPsn: this.social.controls.psn.value,
      });
    } catch (e) {
      console.error(e);
      alert('Não foi possível salvar as redes.');
    }
  }

  /**
   * Altera o e-mail de um usuário
   */
  async changeEmail(event: any) {
    try {
      await this.authStore.updateEmail(this.email.value, this.password.value);
      event.close();
    } catch (e) {
      console.error(e);
      alert('Não foi possível salvar o e-mail.');
    }
  }

  /**
   * Exclue a conta de um usuário
   */
  async deleteProfile(event: any) {
    try {
      await this.authStore.delete();
      event.close();
    } catch (e) {
      console.error(e);
      alert('Não foi possível excluir a conta.');
    }
  }

  private readonly emailSection = viewChild<ElementRef<HTMLElement>>('emailSection');

  constructor() {
    const route = this.route;
    const destroyRef = inject(DestroyRef);
    // A URL é a fonte da aba: link direto e botão voltar do navegador.
    route.queryParamMap
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((params) => this.activeTab.set(this.toTab(params.get('aba'))));
    // Atalhos antigos por fragmento abrem a aba certa.
    route.fragment.pipe(takeUntilDestroyed(destroyRef)).subscribe((fragment) => {
      if (fragment === 'account-email') this.activeTab.set('conta');
      else if (fragment === 'notificacoes') this.activeTab.set('notificacoes');
    });
    afterNextRender(() => {
      route.fragment.pipe(takeUntilDestroyed(destroyRef)).subscribe(fragment => {
        if (fragment !== 'account-email') return;
        // A aba Conta pode acabar de abrir: espera o painel renderizar.
        setTimeout(() => {
          const section = this.emailSection()?.nativeElement;
          section?.scrollIntoView({ block: 'center' });
          section?.querySelector('input')?.focus({ preventScroll: true });
        });
      });
    });
    // Redireciona para a landing se o usuário não estiver autenticado
    effect(() => {
      if (!this.authStore.isAuthenticated()) {
        this.router.navigate(['/']);
      }
    });

    // Carrega os temas de forma reativa quando o perfil estiver carregado
    effect(() => {
      const profile = this.authStore.profile();
      if (profile) {
        void this.loadThemes(profile);
      }
    });
  }
}
