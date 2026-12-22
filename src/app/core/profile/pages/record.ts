import { Component, inject, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ProfileLayoutStore } from '../../../shared/app/profile-layout/profile-layout.store';
import { UiLoading } from '../../../shared/ui/loading';
import { ProfileStore } from '../../userProfiles/profile.store';
import { ZEntryService } from '../../zEntries/zEntries.service';

@Component({
  selector: 'app-profile-record',
  imports: [RouterLink, UiLoading],
  template: `
    <section class="p-4">
      <h1 class="mb-4 text-xl font-medium">
        {{ diary ? 'Registro do diário' : 'Entrada da biblioteca' }}
      </h1>
      @if (record.isLoading()) {
        <ui-loading />
      } @else if (record.error()) {
        <p role="alert" class="text-danger">
          Não foi possível carregar o registro.
        </p>
        <button class="ui-secondary-btn mt-2" (click)="record.reload()">
          Tentar novamente
        </button>
      } @else if (record.value(); as row) {
        <div class="flex items-center gap-4">
          @if (row.game.coverUrl) {
            <img [src]="row.game.coverUrl" alt="" class="w-20 rounded" />
          }
          <div class="min-w-0">
            <a
              class="text-blue-11 hover:underline"
              [routerLink]="['/jogo', row.game.slug]">
              {{ row.game.name }}
            </a>
            <p class="mt-1 text-sm text-gray-11">
              {{ row.status && statuses[row.status] }}
              @if ('date' in row && row.date) {
                ·
                <time [attr.datetime]="row.date">{{
                  row.date.split('-').reverse().join('/')
                }}</time>
              }
              @if ('platformName' in row && row.platformName) {
                · {{ row.platformName }}
              } @else if (row.playedPlatform) {
                · {{ row.playedPlatform }}
              }
              @if ('replays' in row && row.replays) {
                ·
                {{
                  row.replays === 1
                    ? 'Rejogado 1 vez'
                    : 'Rejogado ' + row.replays + ' vezes'
                }}
              }
              @if (row.playtimeMinutes) {
                · {{ row.playtimeMinutes }} min
              }
              @if ('rating' in row && row.rating) {
                · ★ {{ row.rating }}
              }
            </p>
          </div>
        </div>
      } @else {
        <p class="text-gray-11">Registro indisponível.</p>
      }
      @if (profile(); as owner) {
        <a
          class="mt-5 inline-block text-sm text-blue-11 hover:underline"
          [routerLink]="
            diary
              ? ['/player', owner.gamertag, 'diario']
              : ['/player', owner.gamertag]
          "
          [queryParams]="
            !diary && record.hasValue() ? { t: record.value()?.status } : {}
          ">
          {{ diary ? 'Ver diário' : 'Ver biblioteca' }}
        </a>
      }
    </section>
  `,
})
export class ProfileRecordPage {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap);
  private readonly entries = inject(ZEntryService);
  readonly profile = inject(ProfileStore).current;
  readonly diary = this.route.snapshot.data['diary'] === true;
  readonly statuses = {
    completed: 'Zerou',
    playing: 'Jogando',
    dropped: 'Dropou',
    backlog: 'Na biblioteca',
    wishlist: 'Na lista de desejos',
  };
  readonly record = resource({
    params: () => {
      const owner = this.profile()?.fingerprint;
      const entryId = this.params()?.get('id');
      return owner && entryId ? { owner, entryId } : undefined;
    },
    loader: async ({ params: { owner, entryId } }) => {
      const filters = { entryId, pageSize: 1 };
      const page = this.diary
        ? await this.entries.getDiary(owner, filters)
        : await this.entries.getUserEntries(owner, 'all', filters);
      return page.rows.find((row) => row.$id === entryId) ?? null;
    },
  });

  constructor() {
    inject(ProfileLayoutStore).sidebarComponent.set(null);
  }
}
