export type RegisterField = 'gamertag' | 'email' | 'password' | 'name' | 'inviteCode';

export interface RegisterError {
  /** Campo que precisa de correção; sem campo, o erro é do formulário. */
  field?: RegisterField;
  message: string;
  /** O e-mail já tem conta: a tela oferece entrar ou recuperar a senha. */
  existingAccount?: boolean;
}

const GENERIC: RegisterError = {
  message:
    'Não foi possível criar sua conta agora. Verifique sua conexão e tente novamente.',
};

/**
 * Traduz falhas do Appwrite e da API em mensagens para a pessoa, indicando o
 * campo a corrigir. Nunca repete o texto bruto do servidor na interface.
 */
export function registerErrorFor(error: unknown): RegisterError {
  const e = (error ?? {}) as { code?: unknown; type?: unknown; message?: unknown };
  const type = typeof e.type === 'string' ? e.type : '';
  const message = typeof e.message === 'string' ? e.message : '';
  switch (type) {
    case 'REGISTRATION_INVITE_INVALID':
      return {
        field: 'inviteCode',
        message:
          'Este código de convite não é válido. Confira o código ou apague o campo para continuar sem ele.',
      };
    case 'REGISTRATION_INVITE_SELF':
      return {
        field: 'inviteCode',
        message: 'Você não pode usar o seu próprio código de convite.',
      };
    case 'REGISTRATION_GAMERTAG_INVALID':
      return {
        field: 'gamertag',
        message: 'Use de 3 a 128 caracteres: letras, números ou _.',
      };
    case 'REGISTRATION_EMAIL_REQUIRED':
      return {
        message:
          'Sua conta não tem um e-mail confirmado. Use outra forma de entrar ou cadastre-se com e-mail e senha.',
      };
    case 'user_invalid_credentials':
      return {
        existingAccount: true,
        message: 'Já existe uma conta com este e-mail.',
      };
    case 'password_recently_used':
    case 'password_personal_data':
      return {
        field: 'password',
        message: 'Escolha uma senha que não use seu nome, e-mail ou gamertag.',
      };
    case 'general_rate_limit_exceeded':
      return {
        message:
          'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.',
      };
  }
  if (e.code === 429)
    return {
      message:
        'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.',
    };
  if (type === 'general_argument_invalid') {
    if (message.includes('`password`'))
      return {
        field: 'password',
        message:
          'Escolha outra senha: use pelo menos 8 caracteres e evite senhas muito comuns.',
      };
    if (message.includes('`email`'))
      return { field: 'email', message: 'Informe um e-mail válido.' };
  }
  if (e.code === 401)
    return {
      message:
        'Não conseguimos confirmar esta conta. Saia de outras contas abertas neste navegador e tente novamente.',
    };
  return GENERIC;
}
