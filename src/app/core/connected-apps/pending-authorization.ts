import { safeSessionStorage } from '../../utils/platform-storage';

const KEY = 'zetho:pending-authorization:v1';
const TTL_MS = 15 * 60 * 1000;
const PARAMS = [
  'client_id',
  'redirect_uri',
  'response_type',
  'code_challenge',
  'code_challenge_method',
  'resource',
  'scope',
  'state',
] as const;

export type AuthorizationParams = Partial<Record<(typeof PARAMS)[number], string>>;

export function readAuthorizationParams(source: {
  get(name: string): string | null;
}): AuthorizationParams {
  const params: AuthorizationParams = {};
  for (const name of PARAMS) {
    const value = source.get(name);
    if (value !== null) params[name] = value;
  }
  return params;
}

/**
 * Pedido de um aplicativo guardado só nesta aba enquanto a pessoa entra. Ficam
 * apenas os parâmetros; o caminho de volta é sempre o interno, nunca uma URL
 * recebida de fora.
 */
export function savePendingAuthorization(params: AuthorizationParams) {
  safeSessionStorage.setItem(KEY, JSON.stringify({ params, savedAt: Date.now() }));
}

/** Caminho interno para retomar o pedido, usado uma única vez. */
export function takePendingAuthorizationPath(): string | null {
  const raw = safeSessionStorage.getItem(KEY);
  if (!raw) return null;
  safeSessionStorage.removeItem(KEY);
  try {
    const { params, savedAt } = JSON.parse(raw);
    const age = Date.now() - savedAt;
    if (!(age >= 0 && age <= TTL_MS)) return null;
    const known = readAuthorizationParams({
      get: (name) => (typeof params?.[name] === 'string' ? params[name] : null),
    });
    return known.client_id ? `/conectar-aplicativo?${new URLSearchParams(known)}` : null;
  } catch {
    return null;
  }
}
