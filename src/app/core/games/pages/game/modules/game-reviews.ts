import { UiFounderBadge } from '../../../../../shared/ui/founder-badge';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { appwrite } from '../../../../../shared/infra/appwrite/appwrite.client';
import { AuthStore } from '../../../../auth/auth.store';
import { GameStore } from '../../../game.store';
import { GameController } from '../../../game.controller';
import { RatingsService, RatingRow } from '../../../../ratings/ratings.service';
import { UiTextComposer } from '../../../../../shared/ui/text-composer/text-composer';
import { RichTextEditorComponent } from '../../../../../shared/ui/rich-text-editor/rich-text-editor';
import { AppStartingRating } from '../../../../../shared/ui/star-rating/star-rating';
import { UiLoading } from '../../../../../shared/ui/loading';
import { UiShareModal } from '../../../../share/share-modal';
import { ShareCardData } from '../../../../share/share.types';
import { ReviewSpoilerGate } from '../../../../ratings/components/review-spoiler-gate';
import { ReportAction } from '../../../../../shared/app/safety/report-action';

@Component({
  selector: 'ui-game-reviews',
  standalone: true,
  imports: [UiFounderBadge,
    CommonModule,
    FormsModule,
    RouterLink,
    RichTextEditorComponent,
    UiTextComposer,
    AppStartingRating,
    UiLoading,
    UiShareModal,
    ReviewSpoilerGate,
    ReportAction,
  ],
  template: `
    <article>
      @if (
        authStore.isAuthenticated() && !gameController.isUpcomingRelease()
      ) {
        <header class="flex items-center px-4 py-4 border-b border-gray-6">
          <button
            class="ui-primary-btn ml-auto"
            [disabled]="submitting() || loadingMine()"
            (click)="toggleForm()"
          >
            {{
              showForm()
                ? 'Voltar para críticas'
                : myRating()
                  ? 'Editar minha crítica'
                  : 'Escrever crítica'
            }}
          </button>
        </header>
      }

      <!-- Formulário de Crítica (Tiptap + Stars) -->
      @if (showForm()) {
        <ui-text-composer
          #composer
          [label]="myRating() ? 'Editar crítica de' : 'Crítica de'"
          [subject]="gameStore.currentGame()?.name"
          [action]="myRating() ? 'Salvar crítica' : 'Publicar crítica'"
          [busy]="submitting()"
          [disabled]="!editRating()"
          [error]="reviewError()"
          (send)="submitReview()"
          (cancel)="toggleForm()"
          [class.p-4]="!composer.mobile()"
        >
          <ng-template let-mobile>
            <div class="flex gap-2" [class.flex-col]="!mobile" [class.items-center]="mobile">
              @if (!mobile) {
                <span class="text-sm text-gray-11">Sua nota (0,5 a 5 estrelas)</span>
              }
              <app-star-rating
                class="flex"
                [value]="editRating()"
                (ratingChange)="onRatingChange($event)"
              />
              @if (mobile) {
                <span class="text-xs tabular-nums text-gray-11">
                  {{ editRating() ? (editRating() | number: '1.1-1') + ' / 5' : 'Sua nota' }}
                </span>
              }
            </div>
            <label class="flex flex-col gap-2">
              <span class="text-sm text-gray-11" [class.sr-only]="mobile">
                Título ou resumo rápido (máx. 255 caracteres)
              </span>
              <input
                name="title"
                type="text"
                [placeholder]="mobile ? 'Título (opcional)' : 'Ex: Obra de arte indiscutível!, Bom mas com bugs...'"
                maxlength="255"
                [class]="mobile
                  ? 'border-b border-gray-6 bg-transparent py-2 text-base font-medium text-gray-12 outline-none placeholder:text-gray-11 focus:border-blue-9'
                  : 'border border-gray-6 bg-transparent px-4 py-2 font-light text-gray-12 outline-none focus:ring-2 focus:ring-focus-ring'"
                [(ngModel)]="editTitle"
              />
            </label>
            @if (!mobile) {
              <div class="flex justify-between items-center">
                <span class="text-sm text-gray-11">Sua crítica</span>
                @if (editContent().length > 100) {
                  <small class="text-success">
                    <i class="ph ph-sparkle"></i> Crítica qualificada (+5 Z-Coins!)
                  </small>
                }
              </div>
            }
            <app-rich-text-editor
              #editor
              [compact]="mobile"
              [content]="editContent()"
              (contentChange)="onContentChange($event)"
              [placeholder]="mobile ? 'Escreva sua crítica…' : 'Escreva sua análise. Dá para usar negrito, itálico, listas, citações e títulos.'"
            />
            @if (!mobile) {
              @if (reviewError()) {
                <p role="alert" class="text-sm text-danger">{{ reviewError() }}</p>
              }
              <label class="flex cursor-pointer items-start gap-3 text-sm text-gray-12">
                <input
                  type="checkbox"
                  class="mt-0.5 h-4 w-4 shrink-0 accent-blue-9 focus:ring-2 focus:ring-focus-ring"
                  [checked]="editSpoiler()"
                  (change)="editSpoiler.set($any($event.target).checked)"
                />
                <span class="flex flex-col gap-0.5">
                  Contém spoilers
                  <span class="text-xs text-gray-11">
                    O título e o texto ficam ocultos até cada pessoa escolher ver.
                  </span>
                </span>
              </label>
            }
          </ng-template>
          <ng-container composerTools>
            @if (composer.mobile()) {
              <button type="button"
                class="ui-ghost-btn h-11 rounded-lg px-2 text-sm aria-pressed:bg-blue-3 aria-pressed:text-blue-11"
                [attr.aria-pressed]="editSpoiler()" [disabled]="submitting()"
                (mousedown)="$event.preventDefault()" (click)="toggleSpoiler()">
                <i class="ph" [class.ph-eye-slash]="!editSpoiler()" [class.ph-check]="editSpoiler()" aria-hidden="true"></i>
                Spoiler
              </button>
            }
            @if (myRating()) {
              <button type="button"
                [class]="composer.mobile() ? 'ui-ghost-btn size-11 rounded-lg text-danger' : 'ui-destructive-btn'"
                [attr.data-size]="composer.mobile() ? 'icon' : 'sm'"
                aria-label="Excluir crítica" [disabled]="submitting()" (click)="deleteReview()">
                @if (composer.mobile()) {
                  <i class="ph ph-trash" aria-hidden="true"></i>
                } @else {
                  Excluir crítica
                }
              </button>
            }
          </ng-container>
        </ui-text-composer>
      }
      @if (!showForm() || reviewComposer()?.mobile()) {
        <!-- Feed de Avaliações -->
        <div class="flex flex-col gap-6 divide-y divide-gray-6">
          @if (loading() && ratings().length === 0 && !myRating()) {
            <ui-loading fallback="Carregando avaliações..."></ui-loading>
          } @else {
            <!-- Minha própria avaliação em destaque -->
            @if (myRating(); as mine) {
              <div class="flex flex-col gap-3 p-4">
                <div class="flex items-center gap-2">
                  <div class="flex text-warning">
                    @for (star of getStarsArray(mine.rating); track $index) {
                      <i class="ph-fill ph-star"></i>
                    }
                    @if (mine.rating % 1 !== 0) {
                      <i class="ph-fill ph-star-half"></i>
                    }
                  </div>
                  <span class="font-bold text-gray-12">{{
                    mine.rating.toFixed(1)
                  }}</span>
                </div>
                <ui-review-spoiler-gate
                  #mineSpoiler="spoilerGate"
                  [active]="mine.containsSpoilers"
                  [controls]="'review-text-' + mine.$id"
                />
                @if (mineSpoiler.open() && (mine.title || mine.content)) {
                  <div class="flex flex-col gap-3" [id]="'review-text-' + mine.$id">
                    @if (mine.title) {
                      <h4 class="font-medium text-lg text-gray-12">
                        "{{ mine.title }}"
                      </h4>
                    }
                    @if (mine.content) {
                      <div
                        class="prose   max-w-none prose-p:font-light"
                        [innerHTML]="mine.content"
                      ></div>
                    }
                  </div>
                }
                <footer class="flex gap-3 items-center">
                  <img
                    [src]="getAvatar(mine.profile)"
                    alt="Avatar"
                    class="h-8 w-8 rounded-full object-cover"
                  />
                  <div class="flex flex-col">
                    <div class="flex gap-2 items-center">
                      <span class="text-gray-12 font-medium text-base">{{
                        mine.profile?.gamertag || 'Você'
                      }} <ui-founder-badge [gamertag]="mine.profile?.gamertag" /></span>
                      <span
                        class="text-[10px] bg-blue-9 text-white px-1.5 py-0.5 rounded-full font-medium"
                        >Sua Crítica</span
                      >
                    </div>
                    <span class="text-xs text-gray-10">{{
                      mine.$createdAt | date: 'dd/MM/yyyy'
                    }}</span>
                  </div>
                  <div
                    class="ml-auto flex items-center gap-2 text-sm text-gray-11"
                  >
                    <button
                      class="hover:text-link transition-colors"
                      (click)="shareMyReview()"
                      aria-label="Compartilhar crítica"
                    >
                      <i class="ph ph-share-network text-lg"></i>
                    </button>
                    <button
                      class="hover:text-link transition-colors"
                      (click)="voteReview(mine, 'up')"
                    >
                      <i class="ph ph-caret-up text-lg"></i>
                    </button>
                    <span class="min-w-4 text-center font-medium">{{
                      mine.voteCount || 0
                    }}</span>
                    <button
                      class="hover:text-link transition-colors"
                      (click)="voteReview(mine, 'down')"
                    >
                      <i class="ph ph-caret-down text-lg"></i>
                    </button>
                  </div>
                </footer>
              </div>
            }

            <!-- Outras avaliações -->
            @if (ratings().length === 0 && !myRating()) {
              <div
                class="border border-dashed border-gray-6 py-10 text-center text-gray-11 m-4"
              >
                <i class="ph ph-medal text-4xl mb-2 text-gray-9"></i>
                <p>Nenhuma review publicada para este jogo ainda.</p>
                @if (authStore.isAuthenticated()) {
                  <p class="text-sm mt-1">
                    Seja o primeiro a escrever uma review e ganhe Z-Coins!
                  </p>
                }
              </div>
            }

            @for (review of ratings(); track review.$id) {
              <div class="flex flex-col gap-3 p-4">
                <div class="flex items-center gap-2">
                  <div class="flex text-warning">
                    @for (star of getStarsArray(review.rating); track $index) {
                      <i class="ph-fill ph-star"></i>
                    }
                    @if (review.rating % 1 !== 0) {
                      <i class="ph-fill ph-star-half"></i>
                    }
                  </div>
                  <span class="font-bold text-gray-12">{{
                    review.rating.toFixed(1)
                  }}</span>
                </div>
                <ui-review-spoiler-gate
                  #reviewSpoiler="spoilerGate"
                  [active]="review.containsSpoilers"
                  [controls]="'review-text-' + review.$id"
                />
                @if (reviewSpoiler.open() && (review.title || review.content)) {
                  <div class="flex flex-col gap-3" [id]="'review-text-' + review.$id">
                    @if (review.title) {
                      <h4 class="font-medium text-lg text-gray-12">
                        "{{ review.title }}"
                      </h4>
                    }
                    @if (review.content) {
                      <div
                        class="prose   max-w-none prose-p:font-light"
                        [innerHTML]="review.content"
                      ></div>
                    }
                  </div>
                }
                <footer class="flex gap-3 items-center">
                  <a
                    class="flex items-center gap-3"
                    [routerLink]="['/player', review.profile?.gamertag]"
                  >
                    <img
                      [src]="getAvatar(review.profile)"
                      alt="Avatar"
                      class="h-8 w-8 rounded-full object-cover"
                    />
                    <div class="flex flex-col">
                      <span
                        class="text-gray-12 font-medium text-base hover:underline"
                        >{{ review.profile?.gamertag || 'Jogador Zetho' }} <ui-founder-badge [gamertag]="review.profile?.gamertag" /></span
                      >
                      <span class="text-xs text-gray-10">{{
                        review.$createdAt | date: 'dd/MM/yyyy'
                      }}</span>
                    </div>
                  </a>
                  <div
                    class="ml-auto flex items-center gap-2 text-sm text-gray-11"
                  >
                    <button
                      class="hover:text-link transition-colors"
                      (click)="voteReview(review, 'up')"
                    >
                      <i class="ph ph-caret-up text-lg"></i>
                    </button>
                    <span class="min-w-4 text-center font-medium">{{
                      review.voteCount || 0
                    }}</span>
                    <button
                      class="hover:text-link transition-colors"
                      (click)="voteReview(review, 'down')"
                    >
                      <i class="ph ph-caret-down text-lg"></i>
                    </button>
                    <app-report-action
                      targetType="review"
                      [targetId]="review.$id"
                      [subject]="'a review de @' + (review.profile?.gamertag || 'jogador')"
                    />
                  </div>
                </footer>
              </div>
            }

            @if (hasMore()) {
              <footer class="w-full flex justify-center pt-6">
              <button class="ui-primary-btn" (click)="loadMore()">
                @if (loading()) {
                  <ui-loading [inline]="true" size="sm"></ui-loading>
                }
                Carregar mais críticas
              </button>
              </footer>
            }
          }
        </div>
      }
    </article>

    <ui-share-modal #shareModal [data]="reviewShareData()"></ui-share-modal>
  `,
  styles: ``,
})
export class UiGameReviews implements OnInit {
  ratingsService = inject(RatingsService);
  gameStore = inject(GameStore);
  authStore = inject(AuthStore);
  gameController = inject(GameController);

  private shareModal = viewChild<UiShareModal>('shareModal');

  reviewShareData = computed<ShareCardData | null>(() => {
    const mine = this.myRating();
    const game = this.gameStore.currentGame();
    if (!mine || !game) return null;
    return {
      kind: 'review',
      game: {
        name: game.name,
        coverUrl: game.coverUrl,
        releaseYear: game.releaseYear,
      },
      author: {
        gamertag: mine.profile?.gamertag ?? this.authStore.profile()?.gamertag ?? 'jogador',
        avatarUrl:
          mine.profile?.avatarUrl ?? this.authStore.profile()?.avatarUrl ?? null,
      },
      rating: mine.rating,
      // Review com spoiler: o card leva só nota, jogo e autor.
      content: mine.containsSpoilers ? null : mine.title || mine.content || null,
    };
  });

  shareMyReview() {
    this.shareModal()?.open();
  }

  ratings = signal<RatingRow[]>([]);
  myRating = signal<RatingRow | null>(null);
  page = signal(1);
  totalPages = signal(1);
  loading = signal(false);
  submitting = signal(false);
  showForm = signal(false);
  readonly reviewComposer = viewChild(UiTextComposer);
  readonly reviewError = signal('');
  readonly loadingMine = signal(false);
  private generation = 0;

  // Campos de edição
  editRating = signal<number>(0);
  editTitle = signal<string>('');
  editContent = signal<string>('');
  editSpoiler = signal(false);

  constructor() {
    // Uma atualização da média recria o objeto do jogo, mas mantém a edição em curso.
    const gameId = computed(() => this.gameStore.currentGame()?.$id);
    const viewer = computed(() =>
      this.authStore.isAuthenticated() ? this.authStore.profile()?.$id : null,
    );
    effect(() => {
      const id = gameId();
      viewer();

      untracked(() => {
        this.resetState();
        if (!id) return;
        void this.loadPage();
        void this.loadMyRating();
      });
    });
  }

  ngOnInit(): void {
    // Carregamento inicial já feito pelo effect
  }

  resetState() {
    this.generation++;
    this.loading.set(false);
    this.loadingMine.set(false);
    this.submitting.set(false);
    this.reviewError.set('');
    this.ratings.set([]);
    this.myRating.set(null);
    this.page.set(1);
    this.totalPages.set(1);
    this.showForm.set(false);
    this.clearEditFields();
  }

  clearEditFields() {
    this.editRating.set(0);
    this.editTitle.set('');
    this.editContent.set('');
    this.editSpoiler.set(false);
  }

  async loadPage() {
    const game = this.gameStore.currentGame();
    if (!game) return;

    const generation = this.generation;
    this.loading.set(true);
    try {
      const res = await this.ratingsService.getRatings(
        game.$id,
        this.page(),
        8,
      );
      if (generation !== this.generation) return;
      // Filtrar minha própria avaliação da listagem geral
      const otherReviews = res.items.filter(
        (r) => r.ownerFingerprint !== this.myRating()?.ownerFingerprint,
      );
      this.ratings.update((prev) => [...prev, ...otherReviews]);
      this.totalPages.set(res.totalPages);
    } catch (err) {
      console.error('Erro ao buscar avaliações:', err);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async loadMyRating() {
    const game = this.gameStore.currentGame();
    if (!game || !this.authStore.isAuthenticated()) return;

    const generation = this.generation;
    this.loadingMine.set(true);
    try {
      const mine = await this.ratingsService.getMyRating(game.$id);
      if (generation !== this.generation) return;
      this.myRating.set(mine);

      // Remover minha avaliação do feed principal se ela já estiver lá
      if (mine) {
        this.ratings.update((list) => list.filter((r) => r.$id !== mine.$id));
      }
    } catch (err) {
      console.error('Erro ao buscar minha avaliação:', err);
    } finally {
      if (generation === this.generation) this.loadingMine.set(false);
    }
  }

  toggleSpoiler() {
    this.editSpoiler.update((value) => !value);
  }

  toggleForm() {
    this.reviewError.set('');
    this.showForm.update((val) => !val);
    if (this.showForm()) {
      const mine = this.myRating();
      if (mine) {
        this.editRating.set(mine.rating);
        this.editTitle.set(mine.title || '');
        this.editContent.set(mine.content || '');
        this.editSpoiler.set(mine.containsSpoilers === true);
      } else {
        this.clearEditFields();
      }
    }
  }

  editMyRating(mine: RatingRow) {
    this.editRating.set(mine.rating);
    this.editTitle.set(mine.title || '');
    this.editContent.set(mine.content || '');
    this.editSpoiler.set(mine.containsSpoilers === true);
    this.showForm.set(true);
  }

  onRatingChange(rating: number) {
    this.editRating.set(rating);
  }

  onContentChange(content: string) {
    this.editContent.set(content);
  }

  async submitReview() {
    const game = this.gameStore.currentGame();
    if (!game || this.submitting() || !this.editRating()) return;

    this.reviewError.set('');
    const generation = this.generation;
    this.submitting.set(true);
    try {
      const updated = await this.ratingsService.upsertRating(game.$id, {
        rating: this.editRating(),
        title: this.editTitle(),
        content: this.editContent(),
        containsSpoilers: this.editSpoiler(),
      });

      if (generation !== this.generation) return;
      // Se o usuário escreveu uma review qualificada pela primeira vez, atualizar o saldo local de moedas visualmente
      const wasNew = !this.myRating();
      if (wasNew) {
        const isLong = this.editContent().trim().length > 100;
        const rewardAmount = isLong ? 5 : 1; // 5 Z-Coins para review estruturada, 1 para rápida
        this.authStore.adjustZcoinBalance(rewardAmount);
      }

      this.myRating.set(updated);
      this.showForm.set(false);
      this.clearEditFields();

      // Recarregar feed para sincronizar
      this.ratings.set([]);
      this.page.set(1);
      await Promise.all([this.loadPage(), this.loadMyRating()]);
      if (generation === this.generation) {
        await this.gameController.refreshGameRating();
      }
    } catch (err) {
      if (generation !== this.generation) return;
      this.reviewError.set('Não foi possível salvar a crítica. Tente novamente.');
      console.error('Erro ao salvar crítica:', err);
    } finally {
      if (generation === this.generation) this.submitting.set(false);
    }
  }

  async deleteReview() {
    const game = this.gameStore.currentGame();
    if (!game) return;

    if (!confirm('Deseja realmente excluir sua crítica?')) return;

    const generation = this.generation;
    this.submitting.set(true);
    try {
      await this.ratingsService.deleteRating(game.$id);
      if (generation !== this.generation) return;
      this.myRating.set(null);
      this.showForm.set(false);
      this.clearEditFields();

      // Recarregar feed
      this.ratings.set([]);
      this.page.set(1);
      await this.loadPage();
      if (generation === this.generation) {
        await this.gameController.refreshGameRating();
      }
    } catch (err) {
      if (generation !== this.generation) return;
      this.reviewError.set('Não foi possível excluir a crítica. Tente novamente.');
      console.error('Erro ao excluir crítica:', err);
    } finally {
      if (generation === this.generation) this.submitting.set(false);
    }
  }

  loadMore() {
    if (this.page() < this.totalPages()) {
      this.page.update((p) => p + 1);
      void this.loadPage();
    }
  }

  hasMore() {
    return this.page() < this.totalPages();
  }

  getStarsArray(rating: number): number[] {
    const count = Math.floor(rating);
    return Array(count).fill(0);
  }

  getAvatar(profile: any) {
    if (profile?.avatarUrl) return profile.avatarUrl;

    return appwrite.avatars.getInitials({
      name: profile?.gamertag || 'Jogador',
      width: 64,
      height: 64,
      background: '3e63dd',
    });
  }

  trackByReviewId(index: number, item: RatingRow) {
    return item.$id;
  }

  async voteReview(review: RatingRow, operation: 'up' | 'down') {
    if (!this.authStore.isAuthenticated()) {
      alert('Você precisa estar logado para votar.');
      return;
    }

    try {
      const res = await this.ratingsService.voteRating(review.$id, operation);

      if (this.myRating() && this.myRating()?.$id === review.$id) {
        this.myRating.update((r) =>
          r ? { ...r, voteCount: res.newVoteCount } : null,
        );
      } else {
        this.ratings.update((list) =>
          list.map((r) =>
            r.$id === review.$id ? { ...r, voteCount: res.newVoteCount } : r,
          ),
        );
      }
    } catch (err) {
      console.error('Failed to vote', err);
    }
  }
}
