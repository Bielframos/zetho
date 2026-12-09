import { EmailConfirmationNotice } from '../../../auth/components/email-confirmation-notice';
import { UiFounderBadge } from '../../../../shared/ui/founder-badge';
import { ContentIntentService } from '../../../acquisition/content-intent.service';
import { FollowControl } from '../../../../shared/ui/follow-control';
import {
  Component,
  computed,
  inject,
  signal,
  OnInit,
  OnDestroy,
  ElementRef,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AppStartingRating } from '../../../../shared/ui/star-rating/star-rating';
import { UiLoading } from '../../../../shared/ui/loading';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { RatingsService } from '../../../ratings/ratings.service';
import {
  DashboardService,
  SuggestedConnection,
} from '../../../dashboard/dashboard.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { GameWithEntry, ZEntryRow } from '../../../../types';
import { safeLocalStorage } from '../../../../utils/platform-storage';
import { isQuickEntryAvailable } from '../../../../shared/ui/game-card/game-quick-entry.store';
import { appwrite } from '../../../../shared/infra/appwrite/appwrite.client';
import { themeCampaignId } from '../../../themes/theme-campaign-route';

type ShelfStatus = 'completed' | 'playing' | 'wishlist';
type CoverAction = 'add' | 'change' | 'remove' | 'blocked';

const SHELF_STATUSES: readonly string[] = ['completed', 'playing', 'wishlist'];
const STATUS_LABELS: Record<string, string> = {
  completed: 'Zerei',
  playing: 'Jogando',
  wishlist: 'Quero jogar',
  backlog: 'Na biblioteca',
  dropped: 'Abandonei',
};

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [EmailConfirmationNotice, UiFounderBadge, FollowControl, AppStartingRating, UiLoading],
  templateUrl: './onboarding.html',
  host: { class: 'block' },
})
export class OnboardingPage implements OnInit, OnDestroy {
  private router = inject(Router);
  private route = inject(ActivatedRoute, { optional: true });
  private intent = inject(ContentIntentService);
  private authStore = inject(AuthStore);
  private gameService = inject(GameService);
  private zEntryService = inject(ZEntryService);
  private ratingsService = inject(RatingsService);
  private dashboardService = inject(DashboardService);
  private notification = inject(NotificationStore);
  private heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly owner = this.authStore.profile()?.fingerprint ?? '';
  private readonly storageKey = `zetho:onboarding:v2:${this.owner}`;
  private destroyed = false;
  private searchVersion = 0;
  private suggestionsVersion = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private retryAction?: () => Promise<unknown>;

  step = signal(1);
  query = signal('');
  searching = signal(false);
  searchError = signal(false);
  results = signal<GameWithEntry[]>([]);
  marked = signal<Map<string, GameWithEntry>>(new Map());
  markedList = computed(() => Array.from(this.marked().values()));
  markedCount = computed(() => this.marked().size);
  /** Status aplicado a cada toque numa capa do primeiro passo. */
  activeStatus = signal<ShelfStatus>('completed');
  /** Anúncio para leitores de tela sobre o último toque. */
  announcement = signal('');
  readonly shelfGoal = 5;
  goalProgress = computed(() =>
    Math.min(100, Math.round((this.markedCount() / this.shelfGoal) * 100)),
  );
  rateableGames = computed(() =>
    this.markedList().filter((g) =>
      ['playing', 'completed'].includes(g.zEntry?.status ?? ''),
    ),
  );
  ratings = signal<Record<string, number>>({});
  pending = signal<Set<string>>(new Set());
  restoring = signal(false);
  restoreError = signal(false);
  actionError = signal('');
  busy = computed(() => this.restoring() || this.pending().size > 0);
  suggestions = signal<SuggestedConnection[]>([]);
  loadingSuggestions = signal(false);
  suggestionsError = signal(false);
  readonly statusOptions: { value: ShelfStatus; label: string; icon: string }[] =
    [
      { value: 'completed', label: 'Zerei', icon: 'ph-trophy' },
      { value: 'playing', label: 'Jogando', icon: 'ph-game-controller' },
      { value: 'wishlist', label: 'Quero jogar', icon: 'ph-shopping-bag' },
    ];
  canPlay = isQuickEntryAvailable;

  async ngOnInit() {
    await this.restore();
    if (!this.destroyed) void this.runSearch();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.searchVersion++;
    this.suggestionsVersion++;
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  private persist() {
    if (!this.owner || this.destroyed) return;
    // Store only the resume context. Entries and ratings are reloaded from the server.
    const games = this.markedList().map((g) => ({
      $id: g.$id,
      name: g.name,
      coverUrl: g.coverUrl,
      slug: g.slug,
      releaseDate: g.releaseDate,
      releaseYear: g.releaseYear,
    }));
    safeLocalStorage.setItem(
      this.storageKey,
      JSON.stringify({ step: this.step(), games, status: this.activeStatus() }),
    );
  }

  async restore() {
    this.restoring.set(true);
    this.restoreError.set(false);
    try {
      const raw = safeLocalStorage.getItem(this.storageKey);
      if (!raw || !this.owner) return;
      let draft;
      try {
        draft = JSON.parse(raw);
      } catch {
        safeLocalStorage.removeItem(this.storageKey);
        return;
      }
      if (!Array.isArray(draft?.games) || ![1, 2, 3, 4].includes(draft?.step)) {
        safeLocalStorage.removeItem(this.storageKey);
        return;
      }
      const games = draft.games.filter(
        (g: GameWithEntry) =>
          typeof g?.$id === 'string' && typeof g?.name === 'string',
      ) as GameWithEntry[];
      const restored = await Promise.all(
        games.map(async (game) => {
          const [zEntry, rating] = await Promise.all([
            this.zEntryService.getEntry(this.owner, game.$id),
            this.ratingsService.getMyRating(game.$id),
          ]);
          return { game: { ...game, zEntry }, rating: rating?.rating ?? 0 };
        }),
      );
      if (this.destroyed) return;
      this.marked.set(
        new Map(
          restored
            .filter((r) => !!r.game.zEntry?.status)
            .map((r) => [r.game.$id, r.game]),
        ),
      );
      this.ratings.set(
        Object.fromEntries(restored.map((r) => [r.game.$id, r.rating])),
      );
      this.step.set(draft.step);
      if (SHELF_STATUSES.includes(draft.status))
        this.activeStatus.set(draft.status);
      if (draft.step === 3) void this.loadSuggestions();
    } catch {
      this.restoreError.set(true);
    } finally {
      this.restoring.set(false);
    }
  }

  onQueryInput(value: string) {
    this.query.set(value);
    this.searchVersion++; // Invalidate even while the next request is debounced.
    this.results.set([]);
    this.searchError.set(false);
    this.searching.set(true);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.runSearch(), 350);
  }

  async runSearch() {
    const version = ++this.searchVersion;
    const q = this.query().trim();
    this.searchError.set(false);
    if (q.length === 1) {
      this.searching.set(false);
      this.results.set([]);
      return;
    }
    this.searching.set(true);
    try {
      const res = await this.gameService.searchGame(q, {
        pageSize: 12,
        fingerprint: this.owner,
      });
      // A busca devolve só o ano de lançamento; sem a data completa, jogos que
      // saem mais tarde neste ano pareceriam avaliáveis e a API responderia 400.
      const rows = await this.withReleaseDates(res.rows);
      if (version === this.searchVersion) this.results.set(rows);
    } catch {
      if (version === this.searchVersion) this.searchError.set(true);
    } finally {
      if (version === this.searchVersion) this.searching.set(false);
    }
  }

  private async withReleaseDates(rows: GameWithEntry[]) {
    const missing = rows.filter((g) => g.releaseDate === undefined);
    if (!missing.length) return rows;
    try {
      const full = await this.gameService.getGames(
        missing.map((g) => g.$id),
        { summarized: true, pageSize: missing.length },
      );
      const dates = new Map(full.map((g) => [g.$id, g.releaseDate]));
      return rows.map((g) =>
        dates.has(g.$id) ? { ...g, releaseDate: dates.get(g.$id)! } : g,
      );
    } catch {
      return rows;
    }
  }

  private setPending(key: string, active: boolean) {
    this.pending.update((current) => {
      const next = new Set(current);
      if (active) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  statusFor(game: GameWithEntry) {
    return (
      this.marked().get(game.$id)?.zEntry?.status ?? game.zEntry?.status ?? ''
    );
  }

  statusLabel(status: string | null | undefined) {
    return status ? (STATUS_LABELS[status] ?? '') : '';
  }

  selectStatus(status: ShelfStatus) {
    if (!SHELF_STATUSES.includes(status)) return;
    this.activeStatus.set(status);
    this.persist();
  }

  /** O que um toque na capa faz com o status ativo: marcar, trocar ou desmarcar. */
  coverAction(game: GameWithEntry): CoverAction {
    const current = this.statusFor(game);
    const active = this.activeStatus();
    if (current === active) return 'remove';
    // Jogo não lançado só entra como "Quero jogar".
    if (active !== 'wishlist' && !this.canPlay(game)) return 'blocked';
    return current ? 'change' : 'add';
  }

  coverHint(game: GameWithEntry) {
    if (this.pending().has(game.$id)) return 'Salvando…';
    const active = this.statusLabel(this.activeStatus());
    const current = this.statusLabel(this.statusFor(game));
    switch (this.coverAction(game)) {
      case 'blocked':
        return current
          ? `Na estante como ${current}. Ainda não lançado: só pode ficar em Quero jogar.`
          : 'Ainda não lançado. Escolha Quero jogar para salvar.';
      case 'remove':
        return `Na estante como ${current}. Ative para remover.`;
      case 'change':
        return `Na estante como ${current}. Ative para mudar para ${active}.`;
      default:
        return `Ative para marcar como ${active}.`;
    }
  }

  /** Um toque por jogo: marca com o status ativo, troca para ele ou desmarca. */
  async toggleGame(game: GameWithEntry) {
    if (this.pending().has(game.$id)) return;
    const action = this.coverAction(game);
    if (action === 'blocked') {
      this.announcement.set(
        `${game.name} ainda não foi lançado. Escolha Quero jogar para salvar.`,
      );
      return;
    }
    const status = action === 'remove' ? null : this.activeStatus();
    if (await this.saveStatus(game, status))
      this.announcement.set(
        status
          ? `${game.name} salvo como ${this.statusLabel(status)}.`
          : `${game.name} removido da estante.`,
      );
  }

  async removeGame(game: GameWithEntry) {
    if (await this.saveStatus(game, null))
      this.announcement.set(`${game.name} removido da estante.`);
  }

  /** Resolve `true` só quando o status foi confirmado pelo servidor. */
  async saveStatus(
    game: GameWithEntry,
    status: ZEntryRow['status'],
  ): Promise<boolean> {
    if (
      !this.owner ||
      this.pending().has(game.$id) ||
      this.restoring() ||
      this.restoreError()
    )
      return false;
    if (
      status &&
      !['playing', 'backlog', 'completed', 'dropped', 'wishlist'].includes(
        status,
      )
    )
      return false;
    if ((status === 'playing' || status === 'completed') && !this.canPlay(game))
      return false;
    this.setPending(game.$id, true);
    this.actionError.set('');
    try {
      const current = await this.zEntryService.getEntry(this.owner, game.$id);
      const entry =
        current?.status === (status || null)
          ? current
          : await this.zEntryService.createEntryLog(
              this.owner,
              game.$id,
              current,
              { status: status || null },
            );
      const updated = {
        ...game,
        zEntry: { ...current, ...entry, status: status || null } as ZEntryRow,
      };
      this.marked.update((map) => {
        const next = new Map(map);
        if (status) next.set(game.$id, updated);
        else next.delete(game.$id);
        return next;
      });
      this.results.update((rows) =>
        rows.map((g) => (g.$id === game.$id ? updated : g)),
      );
      this.persist();
      // A failed rating read must not undo a successfully saved shelf entry.
      if (status && this.ratings()[game.$id] === undefined) {
        try {
          const rating = await this.ratingsService.getMyRating(game.$id);
          this.ratings.update((values) => ({
            ...values,
            [game.$id]: rating?.rating ?? 0,
          }));
        } catch {
          this.actionError.set(
            `O jogo foi salvo, mas não conseguimos carregar a nota de ${game.name}. Tente novamente antes de avaliar.`,
          );
          this.retryAction = () => this.saveStatus(updated, status);
        }
      }
      return true;
    } catch {
      this.actionError.set(
        `Não foi possível atualizar ${game.name}. Tente novamente para confirmar a alteração.`,
      );
      this.retryAction = () => this.saveStatus(game, status);
      return false;
    } finally {
      this.setPending(game.$id, false);
    }
  }

  async retry() {
    if (!this.busy()) await this.retryAction?.();
  }

  async rateGame(gameId: string, rating: number) {
    if (this.pending().has(gameId) || this.ratings()[gameId] === undefined)
      return;
    this.setPending(gameId, true);
    this.actionError.set('');
    try {
      if (rating === 0) await this.ratingsService.deleteRating(gameId);
      else await this.ratingsService.upsertRating(gameId, { rating });
      this.ratings.update((values) => ({ ...values, [gameId]: rating }));
    } catch {
      this.actionError.set(
        'Não foi possível salvar a nota. A nota anterior foi mantida.',
      );
      this.retryAction = () => this.rateGame(gameId, rating);
    } finally {
      this.setPending(gameId, false);
    }
  }

  goToStep(step: number) {
    if (this.busy() || this.restoreError()) return;
    this.step.set(step);
    this.persist();
    if (step === 3) void this.loadSuggestions();
    setTimeout(() => {
      if (!this.destroyed) this.heading()?.nativeElement.focus();
    });
  }

  async loadSuggestions() {
    const version = ++this.suggestionsVersion;
    this.loadingSuggestions.set(true);
    this.suggestionsError.set(false);
    try {
      const res = await this.dashboardService.getSuggestedConnections(
        6,
        this.markedList().map((g) => g.$id),
      );
      if (version !== this.suggestionsVersion) return;
      this.suggestions.set(res.items);
    } catch {
      if (version === this.suggestionsVersion) this.suggestionsError.set(true);
    } finally {
      if (version === this.suggestionsVersion)
        this.loadingSuggestions.set(false);
    }
  }

  suggestionAvatar(item: SuggestedConnection) {
    return (
      item.avatarUrl ||
      appwrite.avatars.getInitials({
        name: item.gamertag,
        width: 80,
        height: 80,
        background: '3e63dd',
      })
    );
  }

  async leave(complete = false) {
    if (this.busy()) return;
    if (!complete && !this.restoreError()) this.persist();
    const profile = this.authStore.profile();
    const first = this.markedList()[0];
    const returnPath = this.intent.returnPath(profile?.fingerprint);
    const campaign = themeCampaignId(this.route?.snapshot.queryParamMap.get('tema') ?? null);
    const navigated = campaign
      ? await this.router.navigate(['/temas', campaign])
      : returnPath
      ? await this.router.navigateByUrl(returnPath)
      : first && profile?.gamertag
        ? await this.router.navigate(['/player', profile.gamertag], {
            queryParams: { t: first.zEntry?.status },
          })
        : await this.router.navigate(['/buscar']);
    if (navigated && complete) safeLocalStorage.removeItem(this.storageKey);
    else if (!navigated)
      this.notification.show({
        message: 'Não foi possível abrir a página. Tente novamente.',
        type: 'error',
      });
  }
}
