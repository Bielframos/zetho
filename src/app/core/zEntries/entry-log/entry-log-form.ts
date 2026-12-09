import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthStore } from '../../auth/auth.store';
import { RatingRow, RatingsService } from '../../ratings/ratings.service';
import { PlatformsRepository, platformLogo } from '../platforms.repository';
import { ZEntryService } from '../zEntries.service';
import {
  diaryDay,
  ENTRY_MAX_REPLAYS,
  ENTRY_NOTE_MAX_LENGTH,
  EntryDetailsPatch,
  ZEntryRow,
} from '../zEntries.types';
import { UiSelect, UiSelectOption } from '../../../shared/ui/select';
import { AppStartingRating } from '../../../shared/ui/star-rating/star-rating';
import { UiLoading } from '../../../shared/ui/loading';
import { EntryLogGame, EntryLogSaved } from './entry-log.types';

type Load = 'loading' | 'ready' | 'error';
type Values = {
  startedAt: string;
  finishedAt: string;
  replays: string;
  platform: string;
  completion: string;
  hours: string;
  note: string;
  rating: number;
};
type Field = keyof Values;

const EMPTY: Values = {
  startedAt: '',
  finishedAt: '',
  replays: '',
  platform: '',
  completion: '',
  hours: '',
  note: '',
  rating: 0,
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MIN_DAY = '1950-01-01';
const MAX_PLAYTIME_MINUTES = 2147483647;
const LOGGABLE = new Set(['completed', 'playing', 'dropped', 'backlog']);
const COMPLETIONS = [
  'Campanha Principal',
  'História + Extras',
  '100%/Platina/Mestre',
];

/** Dia civil local (AAAA-MM-DD) — o "hoje" de quem está registrando. */
export function localToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Mensagem em português da API (erros de regra) ou um texto genérico. */
export function entryApiMessage(error: unknown, fallback: string): string {
  if ((error as { status?: number })?.status !== 400) return fallback;
  try {
    const body = JSON.parse((error as Error).message);
    return typeof body?.message === 'string' && body.message
      ? body.message
      : fallback;
  } catch {
    return fallback;
  }
}

function valuesFrom(entry: ZEntryRow | null): Omit<Values, 'note' | 'rating'> {
  const minutes = entry?.playtimeMinutes;
  return {
    startedAt: diaryDay(entry?.startedAt) ?? '',
    finishedAt: diaryDay(entry?.finishedAt) ?? '',
    replays: entry?.replays == null ? '' : String(entry.replays),
    platform:
      entry?.playedPlatformId ??
      (entry?.playedPlatform ? 'legacy:' + entry.playedPlatform : ''),
    completion: entry?.completionType ?? '',
    hours: minutes == null ? '' : formatHours(minutes),
  };
}

/** Minutos como a pessoa escreve: "12h30" (ou só "12" quando redondo). */
export function formatHours(minutes: number): string {
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${whole}h${String(rest).padStart(2, '0')}` : String(whole);
}

/**
 * Lê horas em formatos comuns ("12", "12,5", "12.5", "12h", "12h30", "12:30",
 * "45min"). Vazio vira `null`; texto que não se entende vira `NaN`.
 */
export function parseHours(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!text) return null;
  let match = /^(\d+)(?:h|:)(\d{1,2})?(?:min|m)?$/.exec(text);
  if (match) {
    const extra = Number(match[2] ?? 0);
    return extra < 60 ? Number(match[1]) * 60 + extra : NaN;
  }
  match = /^(\d+)(?:min|m)$/.exec(text);
  if (match) return Number(match[1]);
  match = /^(\d+(?:[.,]\d+)?)h?$/.exec(text);
  return match ? Math.round(Number(match[1].replace(',', '.')) * 60) : NaN;
}

function sameHours(a: string, b: string) {
  const left = parseHours(a);
  const right = parseHours(b);
  return Number.isNaN(left) || Number.isNaN(right) ? a === b : left === right;
}

const INLINE_FIELDS: Field[] = ['startedAt', 'finishedAt', 'replays', 'hours'];

let nextId = 0;

/**
 * Formulário único do registro de um jogo: datas, rejogadas, nota em
 * estrelas, plataforma, horas, tipo de conclusão e anotação pessoal. Usado na
 * folha aberta após um status e na aba "Meu registro". Nunca altera o status.
 */
@Component({
  selector: 'ui-entry-log-form',
  standalone: true,
  imports: [UiSelect, AppStartingRating, UiLoading],
  host: { class: 'flex min-h-0 flex-col' },
  styles: `
    .entry-link {
      font-size: 0.75rem;
      color: var(--color-blue-11);
      border-radius: 0.25rem;
      padding: 0 0.25rem;
      cursor: pointer;
    }
    .entry-link:hover {
      text-decoration: underline;
    }
    .entry-link:focus-visible {
      outline: 2px solid var(--color-focus-ring);
    }
    .entry-number {
      appearance: textfield;
      -moz-appearance: textfield;
    }
    .entry-number::-webkit-inner-spin-button,
    .entry-number::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
  `,
  template: `
    <form
      class="flex min-h-0 flex-1 flex-col"
      novalidate
      [attr.aria-busy]="saving() || entryLoading()"
      (submit)="$event.preventDefault(); save()"
    >
      <div
        [class]="
          variant() === 'sheet'
            ? 'discreet-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain'
            : ''
        "
      >
        @if (entryLoading()) {
          <ui-loading fallback="Carregando seu registro…" variant="subtle" />
        } @else {
          @if (!canLog()) {
            <p class="px-4 pt-4 text-sm text-gray-11">
              Escolha primeiro um status de jogatina para completar o registro.
            </p>
          }
          <fieldset
            class="m-0 min-w-0 divide-y divide-gray-6 border-0 p-0"
            [disabled]="!canLog() || saving()"
          >
            <legend class="sr-only">Detalhes do registro</legend>

            <section class="grid gap-4 px-4 py-5" [attr.aria-labelledby]="id + '-when'">
              <h3 [id]="id + '-when'" class="flex items-center gap-2 text-gray-12">
                <i class="ph ph-calendar-blank text-gray-10" aria-hidden="true"></i>
                Quando
                <span class="text-xs text-gray-10">opcional</span>
              </h3>
              <div class="grid grid-cols-2 gap-4">
                <div class="grid content-start gap-2">
                  <div class="flex items-center justify-between gap-2 text-sm text-gray-11">
                    <label [for]="id + '-start'">Comecei em</label>
                    @if (values().startedAt === today) {
                      <button type="button" class="entry-link" (click)="set('startedAt', '')">Limpar</button>
                    } @else {
                      <button type="button" class="entry-link" (click)="set('startedAt', today)">Hoje</button>
                    }
                  </div>
                  <input
                    [id]="id + '-start'"
                    type="date"
                    class="text-sm"
                    [min]="minDay"
                    [max]="today"
                    [class]="inputClass"
                    [attr.aria-invalid]="invalid() === 'startedAt' || null"
                    [attr.aria-describedby]="invalid() === 'startedAt' ? id + '-error' : null"
                    [value]="values().startedAt"
                    (input)="set('startedAt', $any($event.target).value)"
                  />
                </div>
                @if (showFinish()) {
                  <div class="grid content-start gap-2">
                    <div class="flex items-center justify-between gap-2 text-sm text-gray-11">
                      <label [for]="id + '-finish'">
                        {{ status() === 'completed' ? 'Zerei em' : 'Terminei em' }}
                      </label>
                      @if (values().finishedAt === today) {
                        <button type="button" class="entry-link" (click)="set('finishedAt', '')">Limpar</button>
                      } @else {
                        <button type="button" class="entry-link" (click)="set('finishedAt', today)">Hoje</button>
                      }
                    </div>
                    <input
                      [id]="id + '-finish'"
                      type="date"
                      class="text-sm"
                      [min]="minDay"
                      [max]="today"
                      [class]="inputClass"
                      [attr.aria-invalid]="invalid() === 'finishedAt' || null"
                      [attr.aria-describedby]="invalid() === 'finishedAt' ? id + '-error' : null"
                      [value]="values().finishedAt"
                      (input)="set('finishedAt', $any($event.target).value)"
                    />
                  </div>
                }
              </div>
              @if (inlineError(); as message) {
                @if (invalid() === 'startedAt' || invalid() === 'finishedAt') {
                  <p [id]="id + '-error'" role="alert" class="text-sm text-danger">{{ message }}</p>
                }
              }
            </section>

            <section class="grid gap-4 px-4 py-5" [attr.aria-labelledby]="id + '-time'">
              <h3 [id]="id + '-time'" class="flex items-center gap-2 text-gray-12">
                <i class="ph ph-clock text-gray-10" aria-hidden="true"></i>
                Quanto tempo
                <span class="text-xs text-gray-10">opcional</span>
              </h3>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="grid content-start gap-2" [class]="status() === 'playing' ? 'sm:col-span-2' : ''">
                  @let preview = hoursPreview();
                  <label class="text-sm text-gray-11" [for]="id + '-hours'">Horas jogadas</label>
                  <input
                    [id]="id + '-hours'"
                    type="text"
                    inputmode="text"
                    autocomplete="off"
                    placeholder="Ex.: 12h30 ou 12,5"
                    [class]="inputClass"
                    [attr.aria-invalid]="invalid() === 'hours' || null"
                    [attr.aria-describedby]="invalid() === 'hours' ? id + '-error' : preview ? id + '-hours-hint' : null"
                    [value]="values().hours"
                    (input)="set('hours', $any($event.target).value)"
                  />
                  @if (invalid() === 'hours') {
                    <p [id]="id + '-error'" role="alert" class="text-sm text-danger">{{ inlineError() }}</p>
                  } @else if (preview) {
                    <p [id]="id + '-hours-hint'" class="text-xs text-gray-10">{{ preview }}</p>
                  }
                  @if (status() === 'playing') {
                    <div role="group" aria-label="Adicionar tempo de jogo" class="flex flex-wrap gap-2">
                      @for (increment of playtimeIncrements; track increment.minutes) {
                        <button
                          type="button"
                          class="ui-action-btn min-h-10 px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50"
                          [disabled]="statusPending() || !canAddPlaytime(increment.minutes)"
                          (click)="addPlaytime(increment.minutes)"
                        >
                          {{ increment.label }}
                        </button>
                      }
                    </div>
                  }
                </div>
                @if (status() === 'completed') {
                  <ui-select
                    label="Como zerou"
                    [compact]="true"
                    [options]="completionOptions"
                    [disabled]="!canLog() || saving()"
                    [value]="values().completion"
                    (valueChange)="set('completion', $event)"
                  />
                }
              </div>
            </section>

            <section class="grid gap-3 px-4 py-5" [attr.aria-labelledby]="id + '-where'">
              <h3 [id]="id + '-where'" class="flex items-center gap-2 text-gray-12">
                <i class="ph ph-monitor text-gray-10" aria-hidden="true"></i>
                Onde jogou
                <span class="text-xs text-gray-10">opcional</span>
              </h3>
              <ui-select
                label="Plataforma"
                [compact]="true"
                [hideLabel]="true"
                [options]="platformOptions()"
                [searchable]="true"
                [disabled]="!canLog() || saving() || platformsLoading() || !!platformsError()"
                [value]="values().platform"
                (valueChange)="set('platform', $event)"
              />
              @if (platformsLoading()) {
                <p class="text-xs text-gray-11">Carregando plataformas…</p>
              }
              @if (platformsError()) {
                <p role="alert" class="text-sm text-danger">
                  {{ platformsError() }}
                  <button type="button" class="text-blue-11 hover:underline" (click)="loadPlatforms()">
                    Tentar novamente
                  </button>
                </p>
              }
            </section>

            @if (showReplays()) {
              <section class="flex items-center justify-between gap-4 px-4 py-5">
                <h3 class="flex items-center gap-2 text-gray-12" [id]="id + '-replays-label'">
                  <i class="ph ph-arrows-clockwise text-gray-10" aria-hidden="true"></i>
                  Rejogadas
                  <span class="text-xs text-gray-10">opcional</span>
                </h3>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="ui-ghost-btn"
                    data-size="icon"
                    aria-label="Diminuir rejogadas"
                    [disabled]="replayCount() <= 0"
                    (click)="stepReplays(-1)"
                  >
                    <i class="ph ph-minus" aria-hidden="true"></i>
                  </button>
                  <input
                    [id]="id + '-replays'"
                    type="number"
                    inputmode="numeric"
                    min="0"
                    [max]="maxReplays"
                    placeholder="0"
                    [attr.aria-labelledby]="id + '-replays-label'"
                    [class]="inputClass + ' entry-number w-16 text-center tabular-nums'"
                    [attr.aria-invalid]="invalid() === 'replays' || null"
                    [attr.aria-describedby]="invalid() === 'replays' ? id + '-error' : null"
                    [value]="values().replays"
                    (input)="set('replays', $any($event.target).value)"
                  />
                  <button
                    type="button"
                    class="ui-ghost-btn"
                    data-size="icon"
                    aria-label="Aumentar rejogadas"
                    [disabled]="replayCount() >= maxReplays"
                    (click)="stepReplays(1)"
                  >
                    <i class="ph ph-plus" aria-hidden="true"></i>
                  </button>
                </div>
              </section>
              @if (invalid() === 'replays') {
                <p [id]="id + '-error'" role="alert" class="px-4 pb-4 text-sm text-danger">{{ inlineError() }}</p>
              }
            }

            <section class="grid gap-4 px-4 py-5" [attr.aria-labelledby]="id + '-opinion'">
              <h3 [id]="id + '-opinion'" class="flex items-center gap-2 text-gray-12">
                <i class="ph ph-star text-gray-10" aria-hidden="true"></i>
                Sua opinião
                <span class="text-xs text-gray-10">opcional</span>
              </h3>
              <div class="grid gap-2">
                <div class="flex flex-wrap items-center gap-3">
                  <app-star-rating
                    [value]="values().rating"
                    [disabled]="!canLog() || ratingState() !== 'ready'"
                    label="Sua nota"
                    (ratingChange)="setRating($event)"
                  />
                  <span class="text-sm tabular-nums text-gray-11">
                    {{ values().rating ? formatRating(values().rating) : 'Sem nota' }}
                  </span>
                </div>
                @if (ratingState() === 'loading') {
                  <ui-loading [inline]="true" size="sm" fallback="Carregando sua nota…" />
                } @else if (ratingState() === 'error') {
                  <p class="text-xs text-gray-11">
                    Não foi possível carregar sua nota.
                    <button type="button" class="text-blue-11 hover:underline" (click)="reloadPrivate()">
                      Tentar novamente
                    </button>
                  </p>
                } @else if (values().rating === 0 && baseline().rating > 0) {
                  <p class="text-xs text-gray-11">
                    Para remover a nota, exclua sua review na aba Reviews.
                  </p>
                }
              </div>
              <div class="grid gap-2">
                <label class="flex items-center gap-2 text-sm text-gray-11" [for]="id + '-note'">
                  <i class="ph ph-lock-simple" aria-hidden="true"></i>
                  Anotação pessoal
                  <span class="text-xs text-gray-10">só você vê</span>
                </label>
                <textarea
                  [id]="id + '-note'"
                  rows="3"
                  [maxLength]="noteMax"
                  placeholder="O que você quer lembrar deste jogo?"
                  class="min-h-24 w-full resize-y rounded-lg border border-line-strong bg-gray-2 px-3 py-2 text-sm text-gray-12 placeholder:text-gray-10 focus:outline-none focus:ring-2 focus:ring-focus-ring disabled:opacity-50"
                  [attr.aria-describedby]="id + '-note-count'"
                  [attr.aria-invalid]="invalid() === 'note' || null"
                  [disabled]="!canLog() || saving() || noteState() !== 'ready'"
                  [value]="values().note"
                  (input)="set('note', $any($event.target).value)"
                ></textarea>
                <div class="flex items-center justify-between gap-2 text-xs text-gray-10">
                  <span>
                    @if (noteState() === 'loading') {
                      Carregando anotação…
                    } @else if (noteState() === 'error') {
                      Não foi possível carregar sua anotação.
                      <button type="button" class="text-blue-11 hover:underline" (click)="reloadPrivate()">
                        Tentar novamente
                      </button>
                    }
                  </span>
                  <span [id]="id + '-note-count'" class="tabular-nums">
                    {{ values().note.length }}/{{ noteMax }}
                  </span>
                </div>
              </div>
            </section>
          </fieldset>
        }
      </div>

      <footer
        [class]="
          variant() === 'sheet'
            ? 'shrink-0 border-t border-gray-6 bg-gray-1 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
            : 'px-4 pb-4'
        "
      >
        @if (footerError(); as message) {
          <p
            role="alert"
            class="mb-3 flex items-start gap-2 rounded-lg border border-danger-line bg-danger-bg p-3 text-sm text-danger"
          >
            <i class="ph ph-warning-circle mt-0.5 shrink-0" aria-hidden="true"></i>
            {{ message }}
          </p>
        }
        <div class="flex items-center justify-end gap-3">
          <p role="status" class="mr-auto flex items-center gap-1.5 text-sm text-success">
            @if (justSaved()) {
              <i class="ph-fill ph-check-circle" aria-hidden="true"></i>
              Registro salvo
            }
          </p>
          @if (variant() === 'sheet') {
            <button type="button" class="ui-secondary-btn" (click)="dismissed.emit()">
              Agora não
            </button>
          }
          <button
            type="submit"
            class="ui-primary-btn"
            [disabled]="!canSave()"
          >
            @if (saving()) {
              <ui-loading [inline]="true" size="sm" />
              Salvando…
            } @else if (statusPending()) {
              Salvando status…
            } @else {
              Salvar registro
            }
          </button>
        </div>
      </footer>
    </form>
  `,
})
export class UiEntryLogForm {
  readonly game = input.required<EntryLogGame>();
  readonly entry = input<ZEntryRow | null>(null);
  readonly variant = input<'sheet' | 'inline'>('inline');
  /** O registro ainda está sendo lido. */
  readonly entryLoading = input(false);
  /** O status escolhido ainda está sendo gravado: salvar fica bloqueado. */
  readonly statusPending = input(false);
  readonly saved = output<EntryLogSaved>();
  readonly dismissed = output<void>();

  private readonly auth = inject(AuthStore);
  private readonly zEntries = inject(ZEntryService);
  private readonly ratings = inject(RatingsService);
  private readonly platformsRepository = inject(PlatformsRepository);
  private readonly destroyRef = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly id = `entry-log-${nextId++}`;
  readonly today = localToday();
  readonly minDay = MIN_DAY;
  readonly maxReplays = ENTRY_MAX_REPLAYS;
  readonly noteMax = ENTRY_NOTE_MAX_LENGTH;
  readonly playtimeIncrements = [
    { minutes: 30, label: '+30min' },
    { minutes: 60, label: '+1h' },
    { minutes: 120, label: '+2h' },
    { minutes: 300, label: '+5h' },
  ];
  readonly inputClass =
    'min-h-10 w-full min-w-0 rounded-lg border border-line-strong bg-gray-2 px-3 py-1.5 text-gray-12 placeholder:text-gray-10 focus:outline-none focus:ring-2 focus:ring-focus-ring aria-[invalid=true]:border-danger disabled:opacity-50';

  readonly values = signal<Values>({ ...EMPTY });
  readonly baseline = signal<Values>({ ...EMPTY });
  private readonly touched = new Set<Field>();
  readonly noteState = signal<Load>('loading');
  readonly ratingState = signal<Load>('loading');
  private myRating: RatingRow | null = null;
  private latestEntry: ZEntryRow | null = null;
  private detailsSaved = false;
  private savedRating: number | null = null;
  private loadVersion = 0;

  readonly saving = signal(false);
  readonly error = signal('');
  readonly invalid = signal<Field | null>(null);
  readonly success = signal(false);

  readonly platforms = signal<UiSelectOption[]>([]);
  readonly platformsLoading = signal(true);
  readonly platformsError = signal('');

  readonly status = computed(() => this.entry()?.status ?? null);
  readonly canLog = computed(() => LOGGABLE.has(this.status() ?? ''));
  readonly showFinish = computed(
    () => this.status() === 'completed' || !!this.baseline().finishedAt,
  );
  readonly showReplays = computed(
    () => this.status() === 'completed' || this.replayCount() > 0,
  );
  readonly replayCount = computed(() => {
    const value = Number(this.values().replays || 0);
    return Number.isFinite(value) ? value : 0;
  });
  readonly hasChanges = computed(() => {
    const values = this.values();
    const baseline = this.baseline();
    return (Object.keys(values) as Field[]).some((field) => {
      if (field === 'note')
        return (
          this.noteState() === 'ready' &&
          values.note.trim() !== baseline.note.trim()
        );
      if (field === 'rating')
        return (
          this.ratingState() === 'ready' &&
          values.rating >= 0.5 &&
          values.rating !== baseline.rating
        );
      if (field === 'hours')
        return !sameHours(values.hours, baseline.hours);
      return values[field] !== baseline[field];
    });
  });
  readonly justSaved = computed(() => this.success() && !this.hasChanges());
  /** Mensagem de validação que aparece junto do campo, não no rodapé. */
  readonly inlineError = computed(() =>
    this.invalid() && INLINE_FIELDS.includes(this.invalid()!)
      ? this.error()
      : '',
  );
  readonly footerError = computed(() =>
    this.inlineError() ? '' : this.error(),
  );
  private readonly playtimeMinutes = computed(() => parseHours(this.values().hours));
  /** Confirma como a entrada de horas foi entendida (ex.: "12,5" → "12h30"). */
  readonly hoursPreview = computed(() => {
    const raw = this.values().hours.trim();
    const minutes = this.playtimeMinutes();
    if (!minutes || Number.isNaN(minutes) || /^\d+$/.test(raw)) return '';
    const whole = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `Entendido como ${[whole ? `${whole} h` : '', rest ? `${rest} min` : '']
      .filter(Boolean)
      .join(' ')}`;
  });
  readonly canSave = computed(
    () =>
      this.canLog() &&
      !this.entryLoading() &&
      !this.statusPending() &&
      !this.saving() &&
      this.hasChanges(),
  );

  readonly completionOptions: UiSelectOption[] = [
    { value: '', label: 'Não informado', icon: 'ph-minus-circle' },
    { value: 'Campanha Principal', label: 'Campanha principal', icon: 'ph-flag-checkered' },
    { value: 'História + Extras', label: 'História + extras', icon: 'ph-medal' },
    { value: '100%/Platina/Mestre', label: '100% / Platina / Mestre', icon: 'ph-trophy' },
  ];

  readonly platformOptions = computed<UiSelectOption[]>(() => {
    const options: UiSelectOption[] = [
      { value: '', label: 'Não informado' },
      ...this.platforms(),
    ];
    const legacy = this.entry()?.playedPlatform;
    if (legacy && !this.entry()?.playedPlatformId)
      options.push({
        value: 'legacy:' + legacy,
        label: legacy,
        logo: platformLogo(legacy),
      });
    const savedId = this.entry()?.playedPlatformId;
    if (savedId && !options.some((option) => option.value === savedId))
      options.push({ value: savedId, label: 'Plataforma indisponível' });
    return options;
  });

  constructor() {
    void this.loadPlatforms();
    // Campos que a pessoa ainda não mexeu acompanham o registro mais recente.
    effect(() => {
      const entry = this.entry();
      untracked(() => {
        this.latestEntry = entry;
        const next = valuesFrom(entry);
        this.baseline.update((baseline) => ({ ...baseline, ...next }));
        this.values.update((values) => {
          const merged = { ...values };
          for (const field of Object.keys(next) as (keyof typeof next)[])
            if (!this.touched.has(field)) merged[field] = next[field];
          return merged;
        });
      });
    });
    effect(() => {
      const gameId = this.game().$id;
      const fingerprint = this.auth.profile()?.fingerprint ?? null;
      untracked(() => void this.loadPrivate(gameId, fingerprint));
    });
  }

  set(field: Field, value: string) {
    this.touched.add(field);
    this.values.update((values) => ({ ...values, [field]: value }));
    this.success.set(false);
    if (this.invalid() === field) {
      this.invalid.set(null);
      this.error.set('');
    }
  }

  setRating(rating: number) {
    this.touched.add('rating');
    this.values.update((values) => ({ ...values, rating }));
    this.success.set(false);
  }

  canAddPlaytime(minutes: number) {
    const total = (this.playtimeMinutes() ?? 0) + minutes;
    return Number.isSafeInteger(total) && total <= MAX_PLAYTIME_MINUTES;
  }

  addPlaytime(minutes: number) {
    const total = (this.playtimeMinutes() ?? 0) + minutes;
    this.set('hours', formatHours(total));
  }

  stepReplays(delta: number) {
    const next = Math.min(
      this.maxReplays,
      Math.max(0, Math.trunc(this.replayCount()) + delta),
    );
    this.set('replays', String(next));
  }

  formatRating(value: number) {
    return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }

  reloadPrivate() {
    void this.loadPrivate(
      this.game().$id,
      this.auth.profile()?.fingerprint ?? null,
    );
  }

  async loadPlatforms() {
    this.platformsLoading.set(true);
    this.platformsError.set('');
    try {
      const platforms = await this.platformsRepository.list();
      if (!this.destroyRef.destroyed) this.platforms.set(platforms);
    } catch {
      if (!this.destroyRef.destroyed)
        this.platformsError.set('Não foi possível carregar as plataformas.');
    } finally {
      if (!this.destroyRef.destroyed) this.platformsLoading.set(false);
    }
  }

  /** Anotação e nota são da pessoa autenticada; respostas antigas são descartadas. */
  private async loadPrivate(gameId: string, fingerprint: string | null) {
    const version = ++this.loadVersion;
    this.noteState.set('loading');
    this.ratingState.set('loading');
    // Dados privados exigem a sessão do navegador; no servidor não há o que ler.
    if (!this.browser) return;
    if (!fingerprint) {
      this.noteState.set('error');
      this.ratingState.set('error');
      return;
    }
    const [notes, mine] = await Promise.allSettled([
      this.zEntries.getOwnNotes([gameId]),
      this.ratings.getMyRating(gameId),
    ]);
    if (this.destroyRef.destroyed || version !== this.loadVersion) return;
    if (notes.status === 'fulfilled') {
      this.applyBaseline('note', notes.value[gameId] ?? '');
      this.noteState.set('ready');
    } else this.noteState.set('error');
    if (mine.status === 'fulfilled') {
      this.myRating = mine.value;
      this.applyBaseline('rating', mine.value?.rating ?? 0);
      this.ratingState.set('ready');
    } else this.ratingState.set('error');
  }

  private applyBaseline<K extends Field>(field: K, value: Values[K]) {
    this.baseline.update((baseline) => ({ ...baseline, [field]: value }));
    if (!this.touched.has(field))
      this.values.update((values) => ({ ...values, [field]: value }));
  }

  private fail(field: Field, message: string) {
    this.invalid.set(field);
    this.error.set(message);
    return false;
  }

  /** Valida e monta só o que mudou; `null` quando algo é inválido. */
  private buildPatch(): { patch: EntryDetailsPatch; rating: number | null } | null {
    const values = this.values();
    const baseline = this.baseline();
    for (const field of ['startedAt', 'finishedAt'] as const) {
      const day = values[field];
      if (day && (!DAY.test(day) || day < MIN_DAY || day > localToday()))
        return (this.fail(field, 'Informe uma data válida, até hoje.'), null);
    }
    if (
      values.startedAt &&
      values.finishedAt &&
      values.startedAt > values.finishedAt
    )
      return (
        this.fail(
          'startedAt',
          'A data de início não pode ser depois da data de conclusão.',
        ),
        null
      );
    const replays = values.replays.trim() === '' ? null : Number(values.replays);
    if (
      replays != null &&
      (!Number.isInteger(replays) || replays < 0 || replays > this.maxReplays)
    )
      return (
        this.fail('replays', `Informe de 0 a ${this.maxReplays} rejogadas.`),
        null
      );
    const minutes = this.playtimeMinutes();
    if (
      minutes != null &&
      (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > MAX_PLAYTIME_MINUTES)
    )
      return (
        this.fail('hours', 'Use um formato como 12h30, 12,5 ou 45min.'),
        null
      );
    if (
      values.platform &&
      !this.platformOptions().some((option) => option.value === values.platform)
    )
      return (this.fail('platform', 'Selecione uma plataforma válida.'), null);
    if (values.completion && !COMPLETIONS.includes(values.completion))
      return (
        this.fail('completion', 'Selecione um tipo de conclusão válido.'),
        null
      );
    const note = values.note.trim();
    if (note.length > this.noteMax)
      return (
        this.fail('note', `A anotação pode ter até ${this.noteMax} caracteres.`),
        null
      );

    const patch: EntryDetailsPatch = {};
    if (values.startedAt !== baseline.startedAt)
      patch.startedAt = values.startedAt || null;
    if (values.finishedAt !== baseline.finishedAt)
      patch.finishedAt = values.finishedAt || null;
    if (values.replays !== baseline.replays) patch.replays = replays;
    if (values.platform !== baseline.platform)
      Object.assign(
        patch,
        values.platform.startsWith('legacy:')
          ? { playedPlatform: values.platform.slice(7), playedPlatformId: null }
          : { playedPlatformId: values.platform || null, playedPlatform: null },
      );
    if (
      this.status() === 'completed' &&
      values.completion !== baseline.completion
    )
      patch.completionType = values.completion || null;
    if (!sameHours(values.hours, baseline.hours)) patch.playtimeMinutes = minutes;
    if (this.noteState() === 'ready' && note !== baseline.note.trim())
      patch.note = note || null;
    const rating =
      this.ratingState() === 'ready' &&
      values.rating >= 0.5 &&
      values.rating !== baseline.rating
        ? values.rating
        : null;
    return { patch, rating };
  }

  async save() {
    if (!this.canSave()) return;
    const profile = this.auth.profile();
    if (!profile) {
      this.error.set('Entre na sua conta para registrar seus jogos.');
      return;
    }
    this.error.set('');
    this.invalid.set(null);
    this.success.set(false);
    const built = this.buildPatch();
    if (!built) return;
    const { patch, rating } = built;
    const gameId = this.game().$id;
    const values = this.values();
    const detailsChanged = Object.keys(patch).length > 0;
    this.saving.set(true);
    const [details, rated] = await Promise.allSettled([
      detailsChanged
        ? this.zEntries.saveDetails(
            profile.fingerprint,
            gameId,
            this.latestEntry,
            patch,
          )
        : Promise.resolve(null),
      rating != null
        ? this.ratings.upsertRating(gameId, {
            rating,
            // A API regrava título e texto: preserve a review existente.
            title: this.myRating?.title,
            content: this.myRating?.content,
          })
        : Promise.resolve(null),
    ]);
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    const failures: string[] = [];

    if (details.status === 'fulfilled' && details.value) {
      const result = details.value;
      this.latestEntry = {
        ...(this.latestEntry ?? {}),
        ...result.entry,
      } as ZEntryRow;
      this.detailsSaved = true;
      const saved = valuesFrom(this.latestEntry);
      const fields = Object.keys(saved) as (keyof typeof saved)[];
      this.baseline.update((baseline) => ({
        ...baseline,
        ...saved,
        note: patch.note !== undefined ? (result.note ?? '') : baseline.note,
      }));
      this.values.update((current) => {
        const merged = { ...current };
        for (const field of fields)
          if (current[field] === values[field]) merged[field] = saved[field];
        if (patch.note !== undefined && current.note === values.note)
          merged.note = result.note ?? '';
        return merged;
      });
      for (const field of [...fields, 'note' as const]) this.touched.delete(field);
    } else if (details.status === 'rejected') {
      failures.push(
        entryApiMessage(details.reason, 'Não foi possível salvar o diário.'),
      );
    }

    if (rated.status === 'fulfilled' && rated.value) {
      this.myRating = rated.value;
      this.savedRating = rating;
      this.applyBaseline('rating', rating!);
      this.touched.delete('rating');
    } else if (rated.status === 'rejected') {
      failures.push('Não foi possível salvar sua nota.');
    }

    if (failures.length) {
      this.error.set(failures.join(' ') + ' Tente novamente.');
      return;
    }
    this.success.set(true);
    this.saved.emit({
      entry: this.latestEntry,
      note: this.noteState() === 'ready' ? this.baseline().note || null : null,
      rating: this.savedRating,
      detailsSaved: this.detailsSaved,
    });
  }
}
