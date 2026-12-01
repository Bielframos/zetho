/** Lê o corpo de erro do NestJS que o `SocialApi` repassa como texto. */
export function readApiError(error: unknown): { status?: number; message?: string } {
  if (!(error instanceof Error)) return {};
  try {
    const body = JSON.parse(error.message) as { statusCode?: number; message?: unknown };
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    return {
      status: typeof body.statusCode === 'number' ? body.statusCode : undefined,
      message: typeof message === 'string' ? message : undefined,
    };
  } catch {
    return {};
  }
}
