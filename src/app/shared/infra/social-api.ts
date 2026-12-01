import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { appwrite } from './appwrite/appwrite.client';

@Injectable({ providedIn: 'root' })
export class SocialApi {
  async request<T>(path: string, method: string, body?: unknown, isCurrent?: () => boolean): Promise<T> {
    if (isCurrent && !isCurrent()) throw new Error('Sessão alterada.');
    const jwt = (await appwrite.account.createJWT()).jwt;
    if (isCurrent && !isCurrent()) throw new Error('Sessão alterada.');
    return this.send<T>(path, method, body, { Authorization: `Bearer ${jwt}` });
  }

  requestPublic<T>(path: string): Promise<T> {
    return this.send<T>(path, 'GET', undefined, {});
  }

  private async send<T>(
    path: string,
    method: string,
    body: unknown,
    headers: Record<string, string>,
  ): Promise<T> {
    const response = await fetch(new URL(path, environment.zethoApiEndpoint), {
      method,
      headers: {
        ...headers,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const message = await response.text();
      // `status` é aditivo: permite distinguir rota inexistente (API antiga).
      throw Object.assign(
        new Error(message || `API request failed (${response.status})`),
        { status: response.status },
      );
    }
    if (response.status === 204) return undefined as T;
    const content = await response.text();
    return content ? (JSON.parse(content) as T) : (undefined as T);
  }
}
