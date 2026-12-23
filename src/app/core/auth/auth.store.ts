import { EmailConfirmation } from './email-confirmation';
import { AcquisitionAnalytics } from '../acquisition/acquisition-analytics.service';
import { ContentIntentService } from '../acquisition/content-intent.service';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AppwriteException, Models } from 'appwrite';
import { AuthService } from './auth.service';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { UserProfileService } from '../userProfiles/userProfile.service';
import { UserProfileRow } from '../../types';
import type {
  InviteBonusResponse,
  InviteCodeResponse,
} from '../userProfiles/userProfile.types';
import { NotificationStore } from '../system/notifications/notification.store';
import { ProfileTheme } from '../themes/themes.types';
import { safeSessionStorage } from '../../utils/platform-storage';
import {
  clearPendingOAuthProfile,
  OAuthProviderId,
} from './oauth';

const JWT_TTL_MS = 15 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly confirmation = inject(EmailConfirmation);
  private acquisition = inject(AcquisitionAnalytics);
  private contentIntent = inject(ContentIntentService);
  private userProfileService = inject(UserProfileService);

  private userSignal = signal<Models.User<Models.Preferences> | null>(null);
  private sessionVersionSignal = signal(0);
  readonly sessionVersion = this.sessionVersionSignal.asReadonly();
  private profileSignal = signal<UserProfileRow | null>(null);
  /** Conta autenticada no Appwrite que ainda não escolheu a gamertag. */
  private pendingUserSignal = signal<Models.User<Models.Preferences> | null>(
    null,
  );
  private activeThemeSignal = signal<ProfileTheme | null>(null);
  private loadingSignal = signal(false);
  private cachedJwt = signal<string | null>(null);
  private jwtExpirationTime = signal<number | null>(null);
  private jwtRequestInFlight: Promise<string> | null = null;

  /**
   * Resolve quando a primeira tentativa de restaurar a sessão termina —
   * com ou sem sucesso.
   *
   * O `init()` deixou de bloquear o bootstrap: se bloqueasse, o servidor
   * renderizaria deslogado e o cliente hidrataria já logado, quebrando a
   * hidratação (NG0500) em todo `@if (authStore.user())`. Quem realmente
   * precisa da sessão resolvida — os guards de rota — espera por aqui.
   */
  private initPromise: Promise<void> | null = null;

  get ready(): Promise<void> {
    return this.initPromise ?? Promise.resolve();
  }

  readonly user = computed(() => this.userSignal());
  readonly profile = computed(() => this.profileSignal());
  readonly pendingAccount = computed(() => this.pendingUserSignal());
  readonly activeTheme = computed(() => this.activeThemeSignal());
  readonly isAuthenticated = computed(() => this.user() !== null);
  readonly isAdmin = computed(() => {
    const labels = this.user()?.labels ?? [];
    return labels.includes('admim') || labels.includes('admin');
  });

  readonly loading = computed(() => this.loadingSignal());

  readonly avatarUrl = computed(() => {
    if (!this.profile()?.avatarUrl) {
      return appwrite.avatars.getInitials({
        name: this.profile()?.gamertag,
        width: 160,
        height: 160,
        background: '3e63dd',
      });
    }

    return this.profile()?.avatarUrl!;
  });

  adjustZcoinBalance(delta: number) {
    const current = this.profileSignal();

    if (!current) {
      return;
    }

    this.profileSignal.set({
      ...current,
      zcoinBalance: Number(current.zcoinBalance ?? 0) + delta,
    });
  }

  setZcoinBalance(balance: number) {
    const current = this.profileSignal();
    if (!current) return;
    this.profileSignal.set({ ...current, zcoinBalance: balance });
  }

  setInviteCode(code: string) {
    const current = this.profileSignal();
    if (!current) return;
    this.profileSignal.set({ ...current, inviteCode: code });
  }

  addUnlockedTheme(themeId: string) {
    const current = this.profileSignal();
    if (!current) return;

    const unlockedThemes = current.unlockedThemes ?? [];
    if (unlockedThemes.includes(themeId)) return;

    this.profileSignal.set({
      ...current,
      unlockedThemes: [...unlockedThemes, themeId],
    });
  }

  setActiveTheme(themeId: string | null) {
    const current = this.profileSignal();
    if (!current) return;

    this.profileSignal.set({
      ...current,
      activeThemeId: themeId ?? undefined,
    });

    void this.loadActiveTheme(themeId);
  }

  constructor(
    private authService: AuthService,
    private notification: NotificationStore,
  ) {
    effect(() => {
      const themeId = this.profileSignal()?.activeThemeId ?? null;
      void this.loadActiveTheme(themeId);
    });
  }

  /**
   * Método para registro de novos usuários
   * @param email
   * @param password
   * @param name
   * @param gamertag
   */
  async register(
    email: string,
    password: string,
    name: string,
    gamertag: string,
    inviteCode?: string,
    profileSharingAllowed = false,
  ) {
    const { user, profile } = await this.authService.register(
      email,
      password,
      name,
      gamertag,
      inviteCode,
      profileSharingAllowed,
    );

    this.userSignal.set(user);
    this.profileSignal.set(profile);
    // Email delivery must never turn a successful registration into an error.
    void this.confirmation.send(user);
    this.contentIntent.bind(profile.fingerprint);
    if (profile.registration?.created === true) {
      this.acquisition.emit('sign_up', {
        method: 'password',
        invite_status:
          profile.registration?.inviteAccepted === true
            ? 'accepted'
            : profile.registration
              ? 'none'
              : 'unknown',
      });
    }
  }

  /**
   * Método para exclusão de uma conta
   */
  async delete() {
    try {
      await this.authService.deleteAccount(this.profile()!.$id);
      this.clear();
    } catch (e) {
      throw e;
    }
  }

  /**
   * Método para inicializar o estado de autenticação
   * @returns
   */
  init(): Promise<void> {
    // Idempotente: chamadas concorrentes compartilham a mesma promise.
    this.initPromise ??= this.runInit();
    return this.initPromise;
  }

  private async runInit() {
    const cached = safeSessionStorage.getItem('user');
    if (cached) {
      try {
        this.userSignal.set(JSON.parse(cached));
      } catch {
        safeSessionStorage.removeItem('user');
      }
    }

    this.loadingSignal.set(true);

    try {
      const user = await this.authService.getLoggedInUser();
      if (!user) throw new Error('Sessão não encontrada');
      const existingProfile = await this.userProfileService.getProfileByUserId(
        user.$id,
      );
      if (!existingProfile) {
        // Social sign-in (or a signup interrupted before the profile): keep
        // the session so the person can choose a gamertag and finish.
        this.markProfilePending(user);
        return;
      }
      const profile = await this.authService.completeRegistration(
        existingProfile.gamertag,
      );
      if (profile.registration?.created === true) {
        this.contentIntent.bind(profile.fingerprint);
        this.acquisition.emit('sign_up', {
          method: await this.authService.signUpMethod(),
          invite_status: profile.registration.inviteAccepted
            ? 'accepted'
            : 'none',
        });
      }

      this.userSignal.set(user);
      this.profileSignal.set(profile);

      safeSessionStorage.setItem('user', JSON.stringify(user));
      await this.getJwt();
    } catch (e) {
      this.clear();
    } finally {
      this.loadingSignal.set(false);
    }
  }

  /** Refresh only verification, preserving the session when the network is unavailable. */
  async refreshEmailVerification(): Promise<boolean> {
    const snapshot = this.userSignal();
    if (!snapshot || snapshot.emailVerification) return false;
    const user = await this.authService.getLoggedInUser();
    if (
      this.userSignal() !== snapshot ||
      user?.$id !== snapshot.$id ||
      user.email !== snapshot.email
    ) return false;
    if (!user.emailVerification) return false;
    this.userSignal.set(user);
    safeSessionStorage.setItem('user', JSON.stringify(user));
    return true;
  }

  /**
   * Método para atualizar o estado de autenticação
   */
  async refresh() {
    try {
      const user = await this.authService.getLoggedInUser();
      if (!user) throw new Error('Sessão não encontrada');
      const existingProfile = await this.userProfileService.getProfileByUserId(
        user.$id,
      );
      if (!existingProfile) {
        // Social sign-in (or a signup interrupted before the profile): keep
        // the session so the person can choose a gamertag and finish.
        this.markProfilePending(user);
        return;
      }
      const profile = await this.authService.completeRegistration(
        existingProfile.gamertag,
      );
      if (profile.registration?.created === true) {
        this.contentIntent.bind(profile.fingerprint);
        this.acquisition.emit('sign_up', {
          method: await this.authService.signUpMethod(),
          invite_status: profile.registration.inviteAccepted
            ? 'accepted'
            : 'none',
        });
      }

      this.userSignal.set(user);
      this.profileSignal.set(profile);
      safeSessionStorage.setItem('user', JSON.stringify(user));
      await this.getJwt(true);
    } catch (e) {
      this.clear();
    }
  }

  /**
   * Método de login com e-mail e senha
   * @param email
   * @param password
   */
  async login(email: string, password: string) {
    try {
      const session = await this.authService.login(email, password);
      if (session) await this.refresh();
    } catch (e) {
      this.clear();
      throw e;
    }
    // The account exists but has no profile yet: the gamertag step finishes it.
    if (this.pendingUserSignal()) throw { code: 'profile_pending' };
    if (!this.profile() || !this.user()) {
      this.clear();
      throw new Error('Conclua o cadastro para continuar.');
    }
  }

  /**
   * Conclui a volta do provedor social. Contas com perfil entram direto;
   * contas novas ficam pendentes até escolher a gamertag.
   */
  async signInWithOAuth(
    userId: string,
    secret: string,
  ): Promise<'signed-in' | 'needs-profile'> {
    await this.ready;
    try {
      await this.authService.createOAuthSession(userId, secret);
      const user = await this.authService.getLoggedInUser();
      if (user?.$id !== userId) throw new Error('Sessão social não confirmada');
      await this.refresh();
    } catch (e) {
      this.clear();
      throw e;
    }
    if (this.pendingUserSignal()?.$id === userId) return 'needs-profile';
    if (this.user()?.$id === userId && this.profile()) return 'signed-in';
    this.clear();
    throw new Error('Não foi possível concluir a entrada.');
  }

  /** Cria o perfil de uma conta pendente (login social ou cadastro interrompido). */
  async completePendingRegistration(
    gamertag: string,
    inviteCode?: string,
    profileSharingAllowed = false,
    providerHint?: OAuthProviderId,
  ) {
    const pending = this.pendingUserSignal();
    if (!pending) throw { code: 401, message: 'Entre novamente para continuar.' };
    const profile = await this.authService.completeRegistration(
      gamertag,
      inviteCode,
      profileSharingAllowed,
    );
    if (this.pendingUserSignal() !== pending) return;
    let user = pending;
    if (!pending.name?.trim()) {
      // Same default as the password signup: the gamertag names the account.
      user = await this.authService
        .updateAccountName(gamertag)
        .catch(() => pending);
    }
    const method = profile.registration?.created
      ? await this.authService.signUpMethod(providerHint)
      : null;
    if (this.pendingUserSignal() !== pending) return;
    this.pendingUserSignal.set(null);
    clearPendingOAuthProfile(safeSessionStorage);
    this.userSignal.set(user);
    this.profileSignal.set(profile);
    safeSessionStorage.setItem('user', JSON.stringify(user));
    void this.confirmation.send(user);
    this.contentIntent.bind(profile.fingerprint);
    if (method) {
      this.acquisition.emit('sign_up', {
        method,
        invite_status: profile.registration?.inviteAccepted
          ? 'accepted'
          : 'none',
      });
    }
  }

  private markProfilePending(user: Models.User<Models.Preferences>) {
    this.clear();
    this.pendingUserSignal.set(user);
  }

  /**
   * Método de logout para encerrar a sessão do usuário
   */
  async logout() {
    this.sessionVersionSignal.update((version) => version + 1);
    this.contentIntent.clear();
    clearPendingOAuthProfile(safeSessionStorage);
    try {
      await this.authService.logout();
    } catch {}
    this.clear();
  }

  /**
   * Método para obter um JWT válido do usuário logado
   */
  async getJwt(forceRefresh = false): Promise<string> {
    const currentTime = Date.now();
    const currentJwt = this.cachedJwt();
    const expiresAt = this.jwtExpirationTime();

    if (
      !forceRefresh &&
      currentJwt &&
      expiresAt !== null &&
      currentTime < expiresAt
    ) {
      return currentJwt;
    }

    if (this.jwtRequestInFlight) {
      return this.jwtRequestInFlight;
    }

    try {
      this.jwtRequestInFlight = this.authService.createJWT();
      const token = await this.jwtRequestInFlight;

      this.cachedJwt.set(token);
      this.jwtExpirationTime.set(Date.now() + JWT_TTL_MS);

      return token;
    } catch (e) {
      console.error('Erro ao gerar JWT do Appwrite', e);
      this.cachedJwt.set(null);
      this.jwtExpirationTime.set(null);
      throw e;
    } finally {
      this.jwtRequestInFlight = null;
    }
  }

  private async loadActiveTheme(themeId: string | null | undefined) {
    if (!themeId) {
      this.activeThemeSignal.set(null);
      return;
    }

    try {
      const theme = await appwrite.databases.getRow<any>({
        databaseId: 'app',
        tableId: 'profile_themes',
        rowId: themeId,
      });

      if (this.profileSignal()?.activeThemeId === themeId) {
        this.activeThemeSignal.set(theme as ProfileTheme);
      }
    } catch {
      if (this.profileSignal()?.activeThemeId === themeId) {
        this.activeThemeSignal.set(null);
      }
    }
  }

  /**
   * Método para atualizar o nome do usuário
   * @param newName
   */
  async updateName(newName: string) {
    try {
      const updatedUser = await appwrite.account.updateName({ name: newName });
      this.userSignal.set(updatedUser);

      this.notification.show({
        message: 'Nome salvo.',
        type: 'success',
      });
    } catch (e) {
      console.error(e);
      this.notification.show({
        message: 'Não foi possível salvar o nome.',
        type: 'error',
      });
      throw e;
    }
  }

  /**
   * Método para atualizar a gamertag de um usuário
   * @param newGamertag
   */
  async updateGamertag(newGamertag: string) {
    try {
      const updatedProfile = await this.userProfileService.updateProfile(
        this.profile()!.$id,
        { gamertag: newGamertag },
      );

      this.profileSignal.set(updatedProfile);

      this.notification.show({
        message: 'Gamertag salva.',
        type: 'success',
      });
    } catch (e) {
      console.error(e);
      this.notification.show({
        message: 'Não foi possível salvar a gamertag.',
        type: 'error',
      });
      throw e;
    }
  }

  /**
   * Método para atualização do e-mail de um usuário
   * @param newEmail
   * @param password
   */
  async updateEmail(newEmail: string, password: string) {
    const snapshot = this.userSignal();
    const user = await this.authService.updateEmail(newEmail, password);
    if (this.userSignal() !== snapshot) return;
    this.userSignal.set(user);
    safeSessionStorage.setItem('user', JSON.stringify(user));
    void this.confirmation.send(user);
  }

  /**
   * Método para atualizar a foto do perfil de um usuário
   * @param file
   */
  async updateProfilePic(file: File) {
    try {
      const updatedProfile = await this.authService.updateProfilePic(
        this.profile()!.$id,
        file,
      );

      this.profileSignal.set(updatedProfile);

      this.notification.show({
        message: 'Foto salva.',
        type: 'success',
      });
    } catch (e) {
      const error = e as AppwriteException;
      console.error(e);

      if (error.type === 'storage_invalid_file_size')
        this.notification.show({
          message: 'A imagem passa de 2 MB.',
          type: 'error',
        });
      else if (error.type === 'storage_file_type_unsupported')
        this.notification.show({
          message: 'Use um arquivo de imagem.',
          type: 'error',
        });
      else
        this.notification.show({
          message: 'Não foi possível salvar a foto.',
          type: 'error',
        });
    }
  }

  /** Método genérico para atualização de informações adicionais do perfil */
  async updateProfile(profile: {
    bio?: string;
    socialXbox?: string;
    socialSteam?: string;
    socialPsn?: string;
    socialNintendo?: string;
    favoriteGameIds?: string[];
  }) {
    try {
      const updatedProfile = await this.userProfileService.updateProfile(
        this.profile()!.$id,
        { ...profile },
      );

      this.profileSignal.set(updatedProfile);

      this.notification.show({
        message: 'Perfil salvo.',
        type: 'success',
      });
    } catch (e) {
      console.error(e);

      this.notification.show({
        message: 'Não foi possível salvar o perfil.',
        type: 'error',
      });

      throw e;
    }
  }

  /**
   * Método para limpar o estado de autenticação
   */
  clear() {
    this.sessionVersionSignal.update((version) => version + 1);
    if (this.contentIntent.read()?.owner) this.contentIntent.clear();
    this.userSignal.set(null);
    this.profileSignal.set(null);
    this.pendingUserSignal.set(null);
    this.cachedJwt.set(null);
    this.jwtExpirationTime.set(null);
    this.jwtRequestInFlight = null;
    safeSessionStorage.removeItem('user');
  }

  async getInviteBonus(): Promise<InviteBonusResponse> {
    return this.authService.getInviteBonus();
  }

  async generateInviteCode(): Promise<InviteCodeResponse> {
    const profileId = this.profile()?.$id;
    if (!profileId) throw new Error('Perfil não encontrado.');
    const result = await this.authService.generateInviteCode(profileId);
    this.setInviteCode(result.inviteCode);
    return result;
  }
}
