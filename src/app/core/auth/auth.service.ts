import { Injectable } from '@angular/core';
import { OAuthProvider } from 'appwrite';
import { environment } from '../../../environments/environment';
import { appwrite } from '../../shared/infra/appwrite/appwrite.client';
import { SocialApi } from '../../shared/infra/social-api';
import { UserProfileRow } from '../userProfiles/userProfile.types';
import { UserProfileService } from '../userProfiles/userProfile.service';
import type {
  InviteBonusResponse,
  InviteCodeResponse,
} from '../userProfiles/userProfile.types';
import { safeLocalStorage } from '../../utils/platform-storage';
import {
  isOAuthProvider,
  OAuthProviderId,
  SignUpMethod,
  signUpMethodFor,
} from './oauth';

const APPWRITE_OAUTH: Record<OAuthProviderId, OAuthProvider> = {
  google: OAuthProvider.Google,
  discord: OAuthProvider.Discord,
};

@Injectable({ providedIn: 'root' })
export class AuthService {
  constructor(
    private userProfService: UserProfileService,
    private socialApi: SocialApi,
  ) {}

  /**
   * Método de registro para novos usuários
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
    try {
      // The entry pages are guest-only, so an open session for another
      // address is stale (for example, a social sign-in left without a
      // profile). Close it instead of attaching the new signup to it.
      const active = await this.getLoggedInUser();
      if (active && active.email.toLowerCase() !== email.trim().toLowerCase())
        await this.logout().catch(() => undefined);
      try {
        await appwrite.account.create({
          userId: 'unique()',
          // O nome é opcional no cadastro; a gamertag é o padrão exibido.
          name: name.trim() || gamertag,
          email,
          password,
        });
      } catch (error) {
        if ((error as { code?: number }).code !== 409) throw error;
        // A failed profile step may leave an account behind. Authenticate it
        // before resuming; never infer identity from the duplicate email alone.
      }
      let user = await this.getLoggedInUser();
      if (!user) {
        await this.login(email, password);
        user = await this.getLoggedInUser();
      }
      if (!user || user.email.toLowerCase() !== email.trim().toLowerCase())
        throw {
          message: 'Entre na conta correspondente para concluir o registro.',
          code: 401,
        };
      return {
        user,
        profile: await this.completeRegistration(
          gamertag,
          inviteCode,
          profileSharingAllowed,
        ),
      };
    } catch (error) {
      throw error;
    }
  }

  async completeRegistration(
    gamertag: string,
    inviteCode?: string,
    profileSharingAllowed?: boolean,
  ): Promise<UserProfileRow> {
    const res = await fetch(new URL('profile', environment.zethoApiEndpoint), {
      headers: {
        Authorization: `Bearer ${await this.createJWT()}`,
        'x-appwrite-session': safeLocalStorage.getItem('cookieFallback') ?? '',
        'Content-Type': 'application/json',
      },
      method: 'POST',
      body: JSON.stringify({
        gamertag,
        ...(profileSharingAllowed === undefined
          ? {}
          : { profileSharingAllowed }),
        ...(inviteCode ? { inviteCode } : {}),
      }),
    });

    if (!res.ok) {
      // Only the stable error code is kept; server text never reaches the UI.
      const body = (await res.json().catch(() => null)) as {
        code?: unknown;
      } | null;
      throw {
        message: 'Ocorreu um erro ao fazer o registro.',
        code: res.status,
        ...(typeof body?.code === 'string' ? { type: body.code } : {}),
      };
    }

    return (await res.json()) as UserProfileRow;
  }

  async deleteAccount(profileId: string) {
    await this.socialApi.request('profile/me/deletion', 'POST');
    await appwrite.account.updateStatus();
  }

  /**
   * Método de login com e-mail e senha
   * @param email
   * @param password
   */
  async login(email: string, password: string) {
    try {
      return await appwrite.account.createEmailPasswordSession({
        email,
        password,
      });
    } catch (error) {
      if ((error as { type?: string }).type !== 'user_session_already_exists')
        throw error;
      const current = await this.getLoggedInUser();
      if (!current) throw error;
      if (current.email.toLowerCase() === email.trim().toLowerCase())
        return current;
      // A stale session of another account (the app shows nobody signed in):
      // close it and authenticate with the credentials just typed.
      await this.logout();
      return await appwrite.account.createEmailPasswordSession({
        email,
        password,
      });
    }
  }

  /**
   * Sai para o provedor social. O Appwrite devolve a pessoa a `success` com
   * `userId` e `secret`, que viram uma sessão em `createOAuthSession`.
   * Funciona com o Appwrite em outro domínio, sem depender de cookies de terceiros.
   */
  startOAuth(provider: OAuthProviderId, success: string, failure: string) {
    appwrite.account.createOAuth2Token({
      provider: APPWRITE_OAUTH[provider],
      success,
      failure,
    });
  }

  async createOAuthSession(userId: string, secret: string) {
    try {
      return await appwrite.account.createSession({ userId, secret });
    } catch (error) {
      if ((error as { type?: string }).type !== 'user_session_already_exists')
        throw error;
      const current = await this.getLoggedInUser();
      if (current?.$id === userId) return current;
      await this.logout();
      return await appwrite.account.createSession({ userId, secret });
    }
  }

  /**
   * Método de cadastro segundo o Appwrite: a identidade social vinculada à
   * conta. Sem identidade, a conta foi criada com senha.
   */
  async signUpMethod(hint?: OAuthProviderId): Promise<SignUpMethod> {
    try {
      const { identities } = await appwrite.account.listIdentities();
      return signUpMethodFor(
        identities.map((identity) => identity.provider).find(isOAuthProvider),
      );
    } catch {
      return signUpMethodFor(hint);
    }
  }

  async updateAccountName(name: string) {
    return await appwrite.account.updateName({ name });
  }

  /**
   * Método de logout para encerrar a sessão do usuário
   * @returns
   */
  async logout() {
    return await appwrite.account.deleteSession({ sessionId: 'current' });
  }

  /**
   * Método para gerar um JWT válido do usuário logado
   * @returns
   */
  async createJWT() {
    const token = await appwrite.account.createJWT();
    return token.jwt;
  }

  /**
   * Método para obter os dados do usuário atual
   * @returns
   */
  async getLoggedInUser() {
    try {
      return await appwrite.account.get();
    } catch {
      return null;
    }
  }

  /**
   * Método para atualizar o e-mail do usuário
   */
  async updateEmail(newEmail: string, password: string) {
    return await appwrite.account.updateEmail({ email: newEmail, password });
  }

  async getInviteBonus(): Promise<InviteBonusResponse> {
    const res = await fetch(
      new URL('profile/me/bonus', environment.zethoApiEndpoint),
      {
        headers: {
          Authorization: `Bearer ${await this.createJWT()}`,
          'x-appwrite-session':
            safeLocalStorage.getItem('cookieFallback') ?? '',
        },
      },
    );
    if (!res.ok) throw new Error('Erro ao buscar bônus de convite.');
    return res.json() as Promise<InviteBonusResponse>;
  }

  async generateInviteCode(profileId: string): Promise<InviteCodeResponse> {
    const res = await fetch(
      new URL(`profile/${profileId}/invite-code`, environment.zethoApiEndpoint),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await this.createJWT()}`,
          'x-appwrite-session':
            safeLocalStorage.getItem('cookieFallback') ?? '',
        },
      },
    );
    if (!res.ok) throw new Error('Erro ao gerar código de convite.');
    return res.json() as Promise<InviteCodeResponse>;
  }

  /**
   * Método para gerar uma verificação de e-mail
   */
  async createEmailVerification() {
    await appwrite.account.createEmailVerification({
      url: new URL('/verificacao', environment.appUrl).toString(),
    });
  }

  /**
   * Método que confirma a verificação do e-mail
   * @param userId
   * @param secret
   */
  async verifyEmail(userId: string, secret: string) {
    await appwrite.account.updateEmailVerification({ userId, secret });
  }

  /**
   * Inicia um fluxo de recuperação de senha
   * @param email
   */
  async createRecoveryPass(email: string) {
    await appwrite.account.createRecovery({
      email,
      url: new URL('/redefinir-senha', environment.appUrl).toString(),
    });
  }

  /**
   * Encerra o fluxo de recuperação de senha
   * @param userId
   * @param secret
   * @param password
   */
  async recoveryPass(userId: string, secret: string, password: string) {
    await appwrite.account.updateRecovery({ userId, secret, password });
  }

  /**
   * Atualiza a foto de perfil de um usuário
   * @param profileId
   * @param file
   * @returns
   */
  async updateProfilePic(profileId: string, file: File) {
    const currentPic = await appwrite.storage
      .getFile({
        bucketId: 'profile-pics',
        fileId: profileId,
      })
      .catch(() => null);

    if (currentPic) {
      await appwrite.storage.deleteFile({
        bucketId: 'profile-pics',
        fileId: profileId,
      });
    }

    const uploadedFile = await appwrite.storage.createFile({
      bucketId: 'profile-pics',
      fileId: profileId,
      file,
    });

    const avatarUrl = appwrite.storage.getFileView({
      bucketId: 'profile-pics',
      fileId: uploadedFile.$id,
    });

    const updatedProfile = await this.userProfService.updateProfile(profileId, {
      avatarUrl: `${avatarUrl}&t=${Date.now()}`,
    });

    return updatedProfile;
  }
}
