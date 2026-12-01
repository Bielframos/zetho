import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiCheckbox } from '../../../../shared/ui/checkbox';
import { UiSectionHeader } from '../../../../shared/ui/section-header';
import { SocialApi } from '../../../../shared/infra/social-api';
import { AuthStore } from '../../auth.store';

@Component({
  selector: 'app-profile-sharing',
  standalone: true,
  imports: [UiCheckbox, UiSectionHeader, FormsModule],
  template: `<section class="border-b border-gray-6" aria-labelledby="privacy-sharing">
    <ui-section-header headingId="privacy-sharing" title="Divulgação" />
    <div class="px-4 pb-4">
      @if (loaded()) {
        <ui-checkbox
          name="profile-sharing"
          [ngModel]="allowed()"
          (ngModelChange)="allowed.set($event)"
          label="Divulgar meu perfil nas redes do Zetho"
          description="Podemos mostrar sua gamertag, foto e link. Opcional; você retira quando quiser."
        />
        <div class="mt-4 flex items-center justify-end gap-3">
          @if (error()) {
            <p class="text-sm text-danger" role="alert">{{ error() }}</p>
          }
          @if (saved()) {
            <p class="text-sm text-success" role="status">Salvo.</p>
          }
          <button
            type="button"
            class="ui-secondary-btn"
            [disabled]="saving()"
            (click)="save()"
          >
            {{ saving() ? 'Salvando…' : 'Salvar' }}
          </button>
        </div>
      } @else if (!error()) {
        <p class="text-sm text-gray-11" role="status">Carregando…</p>
      } @else {
        <p class="text-sm text-danger" role="alert">{{ error() }}</p>
        <button type="button" class="ui-secondary-btn mt-2" (click)="load()">
          Tentar novamente
        </button>
      }
    </div>
  </section>`,
})
export class ProfileSharing {
  // Seção Divulgação de Minha conta › Privacidade.
  private readonly api = inject(SocialApi);
  private readonly auth = inject(AuthStore);
  allowed = signal(false);
  loaded = signal(false);
  saving = signal(false);
  saved = signal(false);
  error = signal('');
  private generation = 0;
  constructor() {
    effect(() => {
      const userId = this.auth.user()?.$id;
      this.generation++;
      this.loaded.set(false);
      this.error.set('');
      this.saved.set(false);
      if (userId) void this.load();
    });
  }
  async load() {
    const generation = ++this.generation;
    this.error.set('');
    try {
      const result = await this.api.request<{ allowed: boolean }>(
        'profile/me/profile-sharing',
        'GET',
        undefined,
        () => generation === this.generation,
      );
      if (generation !== this.generation) return;
      this.allowed.set(result.allowed);
      this.loaded.set(true);
    } catch {
      if (generation === this.generation)
        this.error.set('Não foi possível carregar.');
    }
  }
  async save() {
    if (this.saving()) return;
    const generation = this.generation;
    const allowed = this.allowed();
    this.saving.set(true);
    this.error.set('');
    this.saved.set(false);
    try {
      await this.api.request(
        'profile/me/profile-sharing',
        'PATCH',
        { allowed },
        () => generation === this.generation,
      );
      if (generation === this.generation) this.saved.set(true);
    } catch {
      if (generation === this.generation)
        this.error.set('Não foi possível salvar. Tente de novo.');
    } finally {
      this.saving.set(false);
    }
  }
}
