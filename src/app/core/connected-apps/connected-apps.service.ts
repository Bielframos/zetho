import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { SocialApi } from '../../shared/infra/social-api';
import { AuthorizationParams } from './pending-authorization';

export interface AppScope {
  id: string;
  label: string;
}

/** Pedido válido para mostrar, ou a volta direta ao aplicativo com o erro. */
export type AuthorizationPreview =
  | { client: string; redirectHost: string; scopes: AppScope[] }
  | { redirectTo: string };

export interface ConnectedApp {
  id: string;
  client: string;
  connectedAt: string;
  scopes: AppScope[];
}

/** Aplicativos que acessam a conta pelo MCP. */
@Injectable({ providedIn: 'root' })
export class ConnectedAppsService {
  private readonly api = inject(SocialApi);
  private readonly document = inject(DOCUMENT);

  preview(params: AuthorizationParams) {
    return this.api.request<AuthorizationPreview>(
      `mcp/oauth/authorization?${new URLSearchParams(params)}`,
      'GET',
    );
  }

  decide(params: AuthorizationParams, approve: boolean) {
    return this.api.request<{ redirectTo: string }>('mcp/oauth/authorization', 'POST', {
      params,
      approve,
    });
  }

  /** Volta ao aplicativo que pediu o acesso. */
  leaveTo(url: string) {
    this.document.location.assign(url);
  }

  list() {
    return this.api.request<{ items: ConnectedApp[] }>('mcp/connections', 'GET');
  }

  disconnect(id: string) {
    return this.api.request<void>(`mcp/connections/${encodeURIComponent(id)}`, 'DELETE');
  }
}
