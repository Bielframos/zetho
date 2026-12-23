import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';
import { themeCampaignId } from '../themes/theme-campaign-route';

/** Provedores sociais que o app sabe oferecer; a configuração pública escolhe quais aparecem. */
export const OAUTH_PROVIDERS = ['google', 'discord'] as const;
export type OAuthProviderId = (typeof OAUTH_PROVIDERS)[number];
export type SignUpMethod = 'password' | OAuthProviderId;

export const OAUTH_PROVIDER_INFO: Record<
  OAuthProviderId,
  { label: string; icon: string }
> = {
  google: { label: 'Google', icon: 'ph-google-logo' },
  discord: { label: 'Discord', icon: 'ph-discord-logo' },
};

export function isOAuthProvider(value: unknown): value is OAuthProviderId {
  return (
    typeof value === 'string' &&
    (OAUTH_PROVIDERS as readonly string[]).includes(value)
  );
}

/** Provedores habilitados em `PUBLIC_OAUTH_PROVIDERS`; lista vazia = nenhum botão. */
export function enabledOAuthProviders(
  configured: readonly unknown[] | undefined = (
    environment as { oauthProviders?: readonly unknown[] }
  ).oauthProviders,
): OAuthProviderId[] {
  return [...new Set((configured ?? []).filter(isOAuthProvider))];
}

/** Provedores exibidos nas telas de entrada; sobrescrito em testes. */
export const ENABLED_OAUTH_PROVIDERS = new InjectionToken<
  readonly OAuthProviderId[]
>('ENABLED_OAUTH_PROVIDERS', {
  providedIn: 'root',
  factory: () => enabledOAuthProviders(),
});

/** Método do evento `sign_up`: o provedor social ou, na falta dele, senha. */
export function signUpMethodFor(provider: unknown): SignUpMethod {
  return isOAuthProvider(provider) ? provider : 'password';
}

type FlowStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Contexto guardado só nesta aba entre a saída para o provedor e a volta.
 * O `state` aleatório impede que um link de terceiros conecte esta aba a outra conta.
 */
export interface OAuthFlow {
  state: string;
  provider: OAuthProviderId;
  startedAt: number;
  founder: boolean;
  club: 'mes' | 'votacao' | null;
  campaign: string | null;
  invite: string | null;
}

/** O que a escolha de gamertag precisa saber depois de um login social sem perfil. */
export interface PendingOAuthProfile {
  userId: string;
  provider: OAuthProviderId;
  campaign: string | null;
  invite: string | null;
}

const FLOW_KEY = 'zetho:oauth:flow';
const PENDING_KEY = 'zetho:oauth:pending';
export const OAUTH_FLOW_TTL_MS = 10 * 60 * 1000;
const MAX_INVITE_LENGTH = 64;

function inviteOrNull(value: unknown) {
  return typeof value === 'string' &&
    value.trim() &&
    value.trim().length <= MAX_INVITE_LENGTH
    ? value.trim()
    : null;
}

function campaignOrNull(value: unknown) {
  return typeof value === 'string' ? themeCampaignId(value) : null;
}

function randomState() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function parse(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function beginOAuthFlow(
  storage: FlowStorage,
  input: {
    provider: OAuthProviderId;
    founder?: boolean;
    club?: string | null;
    campaign?: string | null;
    invite?: string | null;
  },
  now = Date.now(),
): OAuthFlow | null {
  const flow: OAuthFlow = {
    state: randomState(),
    provider: input.provider,
    startedAt: now,
    founder: input.founder === true,
    club: input.club === 'mes' || input.club === 'votacao' ? input.club : null,
    campaign: campaignOrNull(input.campaign),
    invite: inviteOrNull(input.invite),
  };
  const serialized = JSON.stringify(flow);
  storage.setItem(FLOW_KEY, serialized);
  // Without storage the return could not be confirmed; refuse before leaving.
  return storage.getItem(FLOW_KEY) === serialized ? flow : null;
}

/** Uso único: o contexto é apagado mesmo quando não confere. */
export function consumeOAuthFlow(
  storage: FlowStorage,
  state: string | null,
  now = Date.now(),
): OAuthFlow | null {
  const stored = parse(storage.getItem(FLOW_KEY));
  storage.removeItem(FLOW_KEY);
  if (
    !stored ||
    !state ||
    stored['state'] !== state ||
    !isOAuthProvider(stored['provider']) ||
    typeof stored['startedAt'] !== 'number' ||
    now - stored['startedAt'] > OAUTH_FLOW_TTL_MS ||
    now < stored['startedAt']
  )
    return null;
  return {
    state,
    provider: stored['provider'],
    startedAt: stored['startedAt'],
    founder: stored['founder'] === true,
    club: stored['club'] === 'mes' || stored['club'] === 'votacao' ? stored['club'] : null,
    campaign: campaignOrNull(stored['campaign']),
    invite: inviteOrNull(stored['invite']),
  };
}

export function savePendingOAuthProfile(
  storage: FlowStorage,
  pending: PendingOAuthProfile,
) {
  storage.setItem(PENDING_KEY, JSON.stringify(pending));
}

/** Só devolve o contexto da mesma conta que está com o perfil pendente. */
export function readPendingOAuthProfile(
  storage: FlowStorage,
  userId: string | null | undefined,
): PendingOAuthProfile | null {
  const stored = parse(storage.getItem(PENDING_KEY));
  if (
    !stored ||
    !userId ||
    stored['userId'] !== userId ||
    !isOAuthProvider(stored['provider'])
  )
    return null;
  return {
    userId,
    provider: stored['provider'],
    campaign: campaignOrNull(stored['campaign']),
    invite: inviteOrNull(stored['invite']),
  };
}

export function clearPendingOAuthProfile(storage: FlowStorage) {
  storage.removeItem(PENDING_KEY);
}
