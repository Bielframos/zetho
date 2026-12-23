import { isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  NgZone,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { createSsrTaskRunner } from '../../utils/ssr-task';
import { AuthStore } from '../auth/auth.store';
import { GameClubService } from './game-club.service';
import type { ClubAction, GameClub } from './game-club.types';

const confirmations = {
  join: 'Você entrou no desafio.',
  leave: 'Você saiu do desafio.',
  vote: 'Voto registrado.',
  unvote: 'Voto retirado.',
  suggest: 'Jogo na fila. Você já pode votar.',
};

@Injectable()
export class GameClubStore {
  private readonly api = inject(GameClubService);
  private readonly auth = inject(AuthStore);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly runTask = createSsrTaskRunner();
  private readonly session = computed(() =>
    JSON.stringify([
      this.auth.sessionVersion(),
      this.auth.user()?.$id,
      this.auth.profile()?.$id,
    ]),
  );
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;

  readonly club = signal<GameClub | null>(null);
  readonly viewer = computed(() => (this.browser ? this.auth.profile() : null));
  readonly loading = signal(true);
  readonly pending = signal<ClubAction | null>(null);
  readonly error = signal('');
  readonly notice = signal('');

  constructor() {
    effect(() => {
      this.session();
      untracked(() => void this.load());
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }

  private requestGuard() {
    const generation = ++this.generation;
    const session = this.session();
    clearTimeout(this.timer);
    return () =>
      !this.destroyRef.destroyed &&
      this.generation === generation &&
      session === this.session();
  }

  load() {
    const current = this.requestGuard();
    this.club.set(null);
    this.error.set('');
    this.notice.set('');
    this.pending.set(null);
    this.loading.set(true);
    return this.runTask(async () => {
      await this.auth.ready;
      if (current()) await this.refresh(current);
    });
  }

  private async refresh(current: () => boolean) {
    try {
      const result = await this.api.get(!!this.viewer(), current);
      if (!current()) return false;
      this.club.set(result);
      this.scheduleRefresh(result);
      return true;
    } catch (error) {
      if (current()) {
        this.club.set(null);
        this.error.set(
          (error as { status?: number })?.status === 404
            ? 'O clube ainda não está disponível.'
            : 'Não foi possível carregar o clube.',
        );
      }
      return false;
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  // Só a API muda o ciclo. O navegador pede uma nova leitura no próximo limite.
  private scheduleRefresh({ poll, endsAt }: GameClub) {
    if (!this.browser) return;
    const next =
      poll.status === 'upcoming'
        ? poll.opensAt
        : poll.status === 'open'
          ? poll.closesAt
          : endsAt;
    const delay = Date.parse(next) - Date.now();
    if (!Number.isFinite(delay)) return;
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(
        () => this.zone.run(() => void this.load()),
        Math.min(2_147_483_647, delay > 0 ? delay + 500 : 60_000),
      );
    });
  }

  async update(action: ClubAction) {
    const club = this.club();
    if (!club || !this.viewer() || this.pending()) return false;
    const current = this.requestGuard();
    this.pending.set(action);
    this.error.set('');
    this.notice.set('');
    try {
      await this.api.update(club.cycle, action, current);
      if (!current() || !(await this.refresh(current)) || !current())
        return false;
      this.notice.set(confirmations[action.kind]);
      return true;
    } catch (error) {
      if (!current()) return false;
      const status = (error as { status?: number })?.status;
      if (status === 409 || status === 404) {
        if ((await this.refresh(current)) && current()) {
          this.error.set('Não deu para concluir. Confira o mês e o jogo.');
        }
      } else {
        this.scheduleRefresh(club);
        this.error.set(
          status === 401 || status === 403
            ? 'Não foi possível confirmar sua sessão. Entre de novo.'
            : 'Não foi possível salvar. Tente de novo.',
        );
      }
      return false;
    } finally {
      if (current()) this.pending.set(null);
    }
  }
}
