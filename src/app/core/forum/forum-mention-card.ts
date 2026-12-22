import { Component, inject, input, linkedSignal, resource } from '@angular/core';
import { igdbCoverLoader } from '../../shared/ui/game-card/game-card';
import { UiLoading } from '../../shared/ui/loading';
import { MentionTarget } from '../../shared/ui/rich-text-editor/mention';
import { GameRepository } from '../games/games.repository';
import { ListService } from '../lists/list.service';
import { listCoverPreviews } from '../lists/lists.controller';
import type { ZereiListRow } from '../lists/lists.type';
import { UserProfileService } from '../userProfiles/userProfile.service';
import { ZEntryService } from '../zEntries/zEntries.service';
import { publicList } from './forum-mentions';

type Summary = {
  title: string;
  covers: string[];
  meta: string;
  description?: string;
};

function coverUrls(urls: (string | null | undefined)[]) {
  const covers = urls
    .filter((url): url is string => typeof url === 'string' && !!url.trim())
    .map((src) => igdbCoverLoader({ src: src.trim(), width: 180 }));
  return [...new Set(covers)].slice(0, 3);
}

const statuses = {
  completed: 'Zerou',
  playing: 'Jogando',
  dropped: 'Dropou',
  backlog: 'Na biblioteca',
  wishlist: 'Na lista de desejos',
};

@Component({
  selector: 'app-forum-mention-card',
  imports: [UiLoading],
  host: {
    popover: 'manual',
    role: 'tooltip',
    class:
      'not-prose fixed inset-auto m-0 w-80 max-w-[calc(100vw-1rem)] border border-gray-6 bg-gray-1 p-0 text-left text-sm text-gray-12 shadow-lg',
  },
  template: `
    @if (summary.isLoading()) {
      <div role="status" class="flex min-h-28 items-center justify-center p-8">
        <ui-loading [inline]="true" size="md" />
        <span class="sr-only">Carregando prévia…</span>
      </div>
    } @else {
      @let kind = kinds[target().type];
      <div class="flex items-start gap-3 p-3">
        @if (covers().length) {
          <div class="flex shrink-0 -space-x-10">
            @for (cover of covers(); track cover) {
              <img
                class="aspect-3/4 w-16 bg-gray-4 object-cover"
                [src]="cover"
                (error)="removeCover(cover)"
                alt="" />
            }
          </div>
        }
        <div class="min-w-0 flex-1">
          <header class="flex items-center gap-1.5 text-xs">
            <i class="ph text-sm text-blue-11" [class]="kind.icon" aria-hidden="true"></i>
            <span class="font-medium text-blue-11">{{ kind.label }}</span>
            @if (target().owner; as owner) {
              <span class="truncate text-gray-11">&#64;{{ owner }}</span>
            }
          </header>
          @if (summary.error() || !summary.hasValue()) {
            <p class="mt-1 text-gray-11">Prévia indisponível.</p>
          } @else if (summary.value(); as item) {
            <p class="mt-1 line-clamp-5 text-pretty wrap-anywhere">
              <span class="font-medium">{{ item.title }}</span>
              @if (item.meta) {
                &ngsp;<small class="whitespace-nowrap text-xs text-gray-11">· {{ item.meta }}</small>
              }
            </p>
            @if (item.description) {
              <p class="mt-1 line-clamp-3 text-xs leading-5 wrap-anywhere text-gray-11">
                {{ item.description }}
              </p>
            }
          }
        </div>
      </div>
    }
  `,
})
export class ForumMentionCard {
  private readonly games = inject(GameRepository);
  private readonly lists = inject(ListService);
  private readonly profiles = inject(UserProfileService);
  private readonly entries = inject(ZEntryService);
  readonly kinds = {
    jogo: { label: 'Jogo', icon: 'ph-game-controller' },
    listas: { label: 'Lista', icon: 'ph-list-bullets' },
    entrada: { label: 'Biblioteca', icon: 'ph-books' },
    diario: { label: 'Diário', icon: 'ph-notebook' },
  };
  readonly target = input.required<MentionTarget>();
  readonly summary = resource({
    params: () => this.target(),
    loader: ({ params }) => this.load(params),
  });

  readonly covers = linkedSignal(() =>
    this.summary.hasValue() ? this.summary.value().covers : [],
  );

  removeCover(url: string) {
    this.covers.update((covers) => covers.filter((cover) => cover !== url));
  }

  private async listCovers(list: ZereiListRow) {
    const covers = coverUrls(listCoverPreviews(list).map((cover) => cover.url));
    if (covers.length >= Math.min(list.itemCount ?? 0, 3)) return covers;

    // Algumas listas antigas não têm as capas salvas nas adições recentes.
    try {
      const { rows } = await this.lists.getItems({ listId: list.$id, limit: 3 });
      return coverUrls([...covers, ...rows.map((row) => row.game?.coverUrl)]);
    } catch {
      return covers;
    }
  }

  private async load({
    type,
    id,
    owner,
  }: MentionTarget): Promise<Summary | undefined> {
    if (type === 'jogo') {
      const [game] = await this.games.findBySlugs(
        [id],
        [
          'name',
          'releaseYear',
          'coverUrl',
          'summaryPt',
          'summary',
          'ratingAvg',
        ],
      );
      if (!game) return;
      return {
        title: game.name,
        meta: [
          game.releaseYear,
          game.ratingAvg
            ? '★ ' +
              game.ratingAvg.toLocaleString('pt-BR', {
                maximumFractionDigits: 1,
              })
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        covers: coverUrls([game.coverUrl]),
        description: game.summaryPt || game.summary,
      };
    }
    const profile = owner
      ? await this.profiles.getProfileByGamertag(owner)
      : null;
    if (owner && !profile?.fingerprint) return;
    if (type === 'listas') {
      const list = profile
        ? (
            await this.lists.getLists({
              userFingerprint: profile.fingerprint,
              bySlug: id,
              onlyPublicOnes: true,
            })
          ).rows[0]
        : await this.lists.getSystemList(id);
      if (!list || !publicList(list) || list.slug !== id) return;
      if (profile && list.ownerFingerprint !== profile.fingerprint) return;
      return {
        title: list.title,
        covers: await this.listCovers(list),
        meta:
          list.itemCount === 1 ? '1 jogo' : (list.itemCount ?? 0) + ' jogos',
        description: list.description,
      };
    }
    if (!profile) return;
    const options = { entryId: id, pageSize: 1 };
    const page =
      type === 'diario'
        ? await this.entries.getDiary(profile.fingerprint, options)
        : await this.entries.getUserEntries(
            profile.fingerprint,
            'all',
            options,
          );
    const row = page.rows.find((item) => item.$id === id);
    if (!row) return;
    const status = row.status ? statuses[row.status] : '';
    const date = 'date' in row && row.date?.split('-').reverse().join('/');
    return {
      title: row.game.name,
      covers: coverUrls([row.game.coverUrl]),
      meta: date || status,
      description: [
        date && status,
        'rating' in row && row.rating && '★ ' + row.rating.toLocaleString('pt-BR'),
        ('platformName' in row && row.platformName) || row.playedPlatform,
        row.playtimeMinutes && row.playtimeMinutes + ' min',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }
}
