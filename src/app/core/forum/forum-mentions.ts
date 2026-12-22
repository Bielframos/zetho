import { computed, inject, Injectable } from '@angular/core';
import type { MentionSearch } from '../../shared/ui/rich-text-editor/mention-picker';
import type { ZereiListRow } from '../lists/lists.type';
import { AuthStore } from '../auth/auth.store';
import { ListService } from '../lists/list.service';
import { STATUS_LABELS } from '../zEntries/entry-log/entry-log.types';
import { ZEntryService } from '../zEntries/zEntries.service';

export function publicList(list: ZereiListRow) {
  return (
    list.isPublic === true && (!list.status || list.status === 'published')
  );
}

@Injectable({ providedIn: 'root' })
export class ForumMentions {
  private readonly auth = inject(AuthStore);
  private readonly lists = inject(ListService);
  private readonly entries = inject(ZEntryService);

  readonly search = computed<MentionSearch>(() => {
    const profile = this.auth.profile();
    return async (type, q) => {
      if (!profile?.fingerprint || !profile.gamertag) return [];
      const owner = profile.fingerprint;
      const prefix = '/player/' + encodeURIComponent(profile.gamertag);
      const pageSize = q ? 8 : 5;
      if (type === 'lists') {
        const page = await this.lists.getLists({
          userFingerprint: owner,
          onlyPublicOnes: true,
          titleQuery: q,
          limit: pageSize,
        });
        return page.rows
          .filter(
            (list) =>
              list.ownerFingerprint === owner &&
              list.ownerType !== 'system' &&
              publicList(list) &&
              list.slug,
          )
          .map((list) => ({
            label: list.title,
            href: prefix + '/listas/' + encodeURIComponent(list.slug),
            detail:
              list.itemCount === 1
                ? '1 jogo'
                : (list.itemCount ?? 0) + ' jogos',
          }));
      }
      if (type === 'diary') {
        const page = await this.entries.getDiary(owner, { q, pageSize });
        return page.rows.map((row) => ({
          label: 'Diário · ' + row.game.name,
          href: prefix + '/diario/' + encodeURIComponent(row.$id),
          detail:
            row.date?.split('-').reverse().join('/') ??
            STATUS_LABELS[row.status],
        }));
      }
      const page = await this.entries.getUserEntries(
        owner,
        type === 'games' ? 'library' : 'all',
        { q, pageSize },
      );
      const owned = page.rows.filter((row) => row.ownerFingerprint === owner);
      if (type === 'games') {
        return owned
          .filter((row) => row.status !== 'wishlist' && row.game.slug)
          .map(({ game }) => ({
            label: game.name,
            href: '/jogo/' + encodeURIComponent(game.slug),
            detail: game.releaseYear ? String(game.releaseYear) : undefined,
          }));
      }
      return owned.map((row) => ({
        label: 'Biblioteca · ' + row.game.name,
        href: prefix + '/entrada/' + encodeURIComponent(row.$id),
        detail: row.status ? STATUS_LABELS[row.status] : undefined,
      }));
    };
  });
}
