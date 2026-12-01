import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiInput } from '../../../../shared/ui/input/input';
import { GameplaySessionsService } from '../../gameplay-sessions.service';
import {
  GameplaySession,
  UpdateSessionDto,
} from '../../gameplay-sessions.types';
import {
  checkVoiceUrl,
  SESSION_PREDEFINED_TAGS,
  toLocalDateTimeInput,
} from '../../session-form.utils';

type EditForm = {
  title: string;
  description: string;
  scheduledAt: string;
  maxPlayers: number | string;
  tags: string[];
  voiceUrl: string;
};

/**
 * Formulário de edição da Jogatina pelo anfitrião, exibido dentro do modal de
 * detalhes. Envia apenas os campos alterados.
 */
@Component({
  selector: 'app-session-edit-form',
  standalone: true,
  imports: [FormsModule, UiInput],
  template: `
    <form
      class="space-y-5 py-4"
      (ngSubmit)="save()"
      aria-labelledby="session-edit-title"
    >
      <h3 id="session-edit-title" class="text-sm font-medium text-gray-12">
        Editar Jogatina
      </h3>

      <ui-input
        label="Título da Jogatina"
        name="title"
        [(ngModel)]="form.title"
        [required]="true"
        variant="secondary"
      />

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <ui-input
            label="Limite de vagas"
            type="number"
            name="maxPlayers"
            [min]="minimumPlayers()"
            [max]="100"
            [(ngModel)]="form.maxPlayers"
            [required]="true"
            variant="secondary"
            describedBy="session-edit-players-hint"
          />
          <p id="session-edit-players-hint" class="mt-1 text-xs text-gray-10">
            Mínimo de {{ minimumPlayers() }}: já há
            {{ session().confirmedCount }} confirmados.
          </p>
        </div>

        <div>
          <label
            for="session-edit-scheduled-at"
            class="mb-1.5 block text-sm text-gray-12"
          >
            Data e horário de início
          </label>
          <input
            id="session-edit-scheduled-at"
            type="datetime-local"
            name="scheduledAt"
            [(ngModel)]="form.scheduledAt"
            [min]="minimumScheduledAt"
            aria-describedby="session-edit-schedule-hint"
            class="w-full rounded-lg border border-line-strong bg-transparent px-3 py-2 text-sm text-gray-12 outline-none focus:ring-2 focus:ring-focus-ring"
            required
          />
          <p id="session-edit-schedule-hint" class="mt-1 text-xs text-gray-10">
            Mudar o horário avisa quem já confirmou ou foi convidado.
          </p>
        </div>
      </div>

      <div>
        <label
          for="session-edit-description"
          class="mb-1.5 block text-sm text-gray-12"
        >
          Descrição ou requisitos
        </label>
        <textarea
          id="session-edit-description"
          name="description"
          rows="3"
          maxlength="2000"
          [(ngModel)]="form.description"
          class="w-full resize-none rounded-lg border border-line-strong bg-transparent p-3 text-sm text-gray-12 outline-none placeholder:text-gray-10 focus:ring-2 focus:ring-focus-ring"
        ></textarea>
      </div>

      <div>
        <ui-input
          label="Link do canal de voz (opcional)"
          name="voiceUrl"
          placeholder="https://discord.gg/..."
          [(ngModel)]="form.voiceUrl"
          [invalid]="!!voiceError()"
          variant="secondary"
          describedBy="session-edit-voice-hint"
        />
        <p
          id="session-edit-voice-hint"
          class="mt-1 text-xs"
          [class.text-danger]="!!voiceError()"
          [class.text-gray-10]="!voiceError()"
        >
          {{ voiceError() || 'Visível só para você e para os confirmados.' }}
        </p>
      </div>

      <fieldset>
        <legend class="mb-2 text-sm text-gray-12">Tags da Jogatina</legend>
        <div class="flex flex-wrap gap-2">
          @for (tag of tagOptions(); track tag) {
            <button
              type="button"
              class="ui-action-btn"
              [class.bg-blue-3]="hasTag(tag)"
              [class.text-blue-11]="hasTag(tag)"
              [attr.aria-pressed]="hasTag(tag)"
              (click)="toggleTag(tag)"
            >
              @if (hasTag(tag)) {
                <i class="ph-fill ph-check-circle" aria-hidden="true"></i>
              } @else {
                <i class="ph ph-plus" aria-hidden="true"></i>
              }
              {{ tag }}
            </button>
          }
        </div>
      </fieldset>

      @if (error()) {
        <p
          class="rounded-lg border border-danger-line bg-danger-bg px-3 py-2 text-sm text-danger"
          role="alert"
        >
          {{ error() }}
        </p>
      }

      <div class="flex justify-end gap-2 border-t border-gray-6 pt-4">
        <button
          type="button"
          class="ui-secondary-btn"
          [disabled]="saving()"
          (click)="cancelled.emit()"
        >
          Cancelar
        </button>
        <button type="submit" class="ui-primary-btn min-w-36" [disabled]="saving()">
          @if (saving()) {
            <i class="ph ph-spinner animate-spin" aria-hidden="true"></i>
            Salvando
          } @else {
            <i class="ph ph-floppy-disk" aria-hidden="true"></i>
            Salvar alterações
          }
        </button>
      </div>
    </form>
  `,
})
export class SessionEditFormComponent {
  private sessionsService = inject(GameplaySessionsService);

  session = input.required<GameplaySession>();
  saved = output<void>();
  cancelled = output<void>();

  readonly minimumScheduledAt = toLocalDateTimeInput(new Date());
  readonly error = signal('');
  readonly voiceError = signal('');
  readonly saving = computed(() =>
    this.sessionsService.isActionLoading(`update:${this.session().$id}`),
  );
  readonly minimumPlayers = computed(() =>
    Math.max(2, this.session().confirmedCount ?? 1),
  );
  /** Mantém tags antigas fora da lista sugerida para não apagá-las. */
  readonly tagOptions = computed(() => [
    ...new Set([...SESSION_PREDEFINED_TAGS, ...(this.session().tags ?? [])]),
  ]);

  form: EditForm = this.emptyForm();

  constructor() {
    effect(() => {
      const session = this.session();
      untracked(() => {
        this.form = this.formFrom(session);
        this.error.set('');
        this.voiceError.set('');
      });
    });
  }

  hasTag(tag: string) {
    return this.form.tags.includes(tag);
  }

  toggleTag(tag: string) {
    this.form.tags = this.hasTag(tag)
      ? this.form.tags.filter((current) => current !== tag)
      : [...this.form.tags, tag];
  }

  async save() {
    const dto = this.buildChanges();
    if (!dto) return;
    if (!Object.keys(dto).length) {
      this.cancelled.emit();
      return;
    }
    const ok = await this.sessionsService.updateSession(this.session().$id, dto);
    if (ok) this.saved.emit();
  }

  /** `null` quando há erro de validação; `{}` quando nada mudou. */
  buildChanges(): UpdateSessionDto | null {
    const session = this.session();
    this.error.set('');
    this.voiceError.set('');
    const dto: UpdateSessionDto = {};

    const title = this.form.title.trim();
    if (!title) {
      this.error.set('Preencha o título da Jogatina.');
      return null;
    }
    if (title !== session.title) dto.title = title;

    const description = this.form.description.trim();
    if (description !== (session.description ?? '').trim()) {
      dto.description = description || null;
    }

    const scheduledAt = new Date(this.form.scheduledAt);
    if (!Number.isFinite(scheduledAt.getTime())) {
      this.error.set('Escolha uma data e horário válidos.');
      return null;
    }
    if (
      this.form.scheduledAt !==
      toLocalDateTimeInput(new Date(session.scheduledAt))
    ) {
      if (scheduledAt.getTime() <= Date.now()) {
        this.error.set('Escolha uma data e horário futuros para a Jogatina.');
        return null;
      }
      dto.scheduledAt = scheduledAt.toISOString();
    }

    const maxPlayers = Number(this.form.maxPlayers);
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 100) {
      this.error.set('O limite de vagas deve ficar entre 2 e 100.');
      return null;
    }
    if (maxPlayers < (session.confirmedCount ?? 1)) {
      this.error.set(
        `Já há ${session.confirmedCount} confirmados; as vagas não podem ficar abaixo disso.`,
      );
      return null;
    }
    if (maxPlayers !== session.maxPlayers) dto.maxPlayers = maxPlayers;

    const voice = checkVoiceUrl(this.form.voiceUrl);
    if (!voice.ok) {
      this.voiceError.set(voice.message);
      return null;
    }
    if (voice.value !== (session.voiceUrl ?? null)) dto.voiceUrl = voice.value;

    const currentTags = session.tags ?? [];
    if (
      this.form.tags.length !== currentTags.length ||
      this.form.tags.some((tag) => !currentTags.includes(tag))
    ) {
      dto.tags = this.form.tags;
    }
    return dto;
  }

  private formFrom(session: GameplaySession): EditForm {
    return {
      title: session.title,
      description: session.description ?? '',
      scheduledAt: toLocalDateTimeInput(new Date(session.scheduledAt)),
      maxPlayers: session.maxPlayers,
      tags: [...(session.tags ?? [])],
      voiceUrl: session.voiceUrl ?? '',
    };
  }

  private emptyForm(): EditForm {
    return {
      title: '',
      description: '',
      scheduledAt: '',
      maxPlayers: 4,
      tags: [],
      voiceUrl: '',
    };
  }
}
