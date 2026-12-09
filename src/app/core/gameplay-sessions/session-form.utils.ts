/** Tags sugeridas nos formulários de criação e edição de Jogatina. */
export const SESSION_PREDEFINED_TAGS = [
  'Necessário microfone',
  'PVP',
  'PVE',
  'Comunicação não ofensiva',
  'Cooperativo',
  'Competitivo',
  'Casual',
  'Iniciantes bem-vindos',
] as const;

/**
 * Mesma janela da API (`SESSION_ACTIVE_WINDOW_MS`): depois do início a
 * Jogatina fica "em andamento" por 3 horas. Usada como término no calendário.
 */
export const SESSION_ACTIVE_WINDOW_MS = 3 * 60 * 60_000;

/** Valor para `<input type="datetime-local">` no fuso do navegador. */
export function toLocalDateTimeInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export type VoiceUrlCheck =
  | { ok: true; value: string | null }
  | { ok: false; message: string };

/** Espelha a validação da API: só https, sem usuário/senha embutidos. */
export function checkVoiceUrl(raw: string | null | undefined): VoiceUrlCheck {
  const value = raw?.trim() ?? '';
  if (!value) return { ok: true, value: null };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return {
      ok: false,
      message: 'Use um link completo, começando com https://',
    };
  }
  if (url.protocol !== 'https:' || !url.hostname) {
    return { ok: false, message: 'O link de voz precisa começar com https://' };
  }
  if (url.username || url.password) {
    return {
      ok: false,
      message: 'O link de voz não pode conter usuário ou senha.',
    };
  }
  if (url.toString().length > 500) {
    return { ok: false, message: 'O link de voz é longo demais.' };
  }
  return { ok: true, value: url.toString() };
}
