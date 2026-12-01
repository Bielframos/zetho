import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { barPercent, formatCount, formatPercent } from './stats-format';

export interface StatsBarItem {
  key: string;
  label: string;
  value: number;
  /** Texto visível do valor; padrão: o número formatado. */
  display?: string;
}

export interface StatsColumnItem {
  key: string;
  /** Rótulo curto visível no eixo (ex.: "½", "mar"). */
  label: string;
  value: number;
  /** Frase completa lida pelo leitor de tela (ex.: "Nota 4,5: 3 avaliações"). */
  description: string;
}

/**
 * Lista com divisórias e barra proporcional (HTML puro). A barra é
 * decorativa: rótulo e valor ficam em texto, na ordem de leitura.
 */
@Component({
  selector: 'ui-stats-bar-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul class="flex flex-col divide-y divide-gray-6" [attr.aria-label]="label()">
      @for (item of rows(); track item.key; let position = $index) {
        <li
          class="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm max-sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto]"
        >
          <span class="flex min-w-0 items-baseline gap-2">
            @if (ranked()) {
              <span class="w-4 shrink-0 text-right text-xs tabular-nums text-gray-10">{{ position + 1 }}</span>
            }
            <span class="truncate text-gray-12" [attr.title]="item.label">{{ item.label }}</span>
          </span>
          <span class="h-2 overflow-hidden rounded-full bg-gray-3" aria-hidden="true">
            <span
              class="block h-full rounded-full bg-blue-9"
              [style.width.%]="item.percent"
            ></span>
          </span>
          <span class="text-right tabular-nums text-gray-11">
            {{ item.display }}
            @if (unit(); as unit) {
              <span class="sr-only">{{ item.value === 1 ? unit[0] : unit[1] }}</span>
            }
          </span>
        </li>
      }
    </ul>
  `,
})
export class UiStatsBarList {
  readonly label = input.required<string>();
  readonly items = input.required<StatsBarItem[]>();
  /** Unidade lida pelo leitor de tela após o número: [singular, plural]. */
  readonly unit = input<readonly string[] | null>(null);
  /** Mostra a posição (1, 2, 3…) antes do rótulo: ranking, não só lista. */
  readonly ranked = input(false);

  readonly rows = computed(() => {
    const items = this.items();
    const max = Math.max(0, ...items.map((item) => item.value));
    return items.map((item) => ({
      ...item,
      display: item.display ?? formatCount(item.value),
      percent: barPercent(item.value, max),
    }));
  });
}

/** Colunas verticais (histograma) em HTML puro, legíveis por leitor de tela. */
@Component({
  selector: 'ui-stats-columns',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul
      class="grid items-end gap-1 px-4 pb-4 pt-2 sm:gap-2"
      [style.gridTemplateColumns]="'repeat(' + rows().length + ', minmax(0, 1fr))'"
      [attr.aria-label]="label()"
    >
      @for (item of rows(); track item.key) {
        <li class="flex min-w-0 flex-col items-center gap-1">
          <span class="h-4 text-[11px] leading-4 tabular-nums text-gray-11" aria-hidden="true">
            {{ item.value ? item.value : '' }}
          </span>
          <span
            class="flex w-full items-end border-b border-gray-6"
            [style.height.px]="height()"
            aria-hidden="true"
          >
            <span
              class="block w-full rounded-t-sm"
              [class.bg-blue-9]="!item.highlight"
              [class.bg-warning]="item.highlight"
              [style.height.%]="item.percent"
            ></span>
          </span>
          <span class="truncate text-xs text-gray-11" aria-hidden="true">{{ item.label }}</span>
          <span class="sr-only">{{ item.description }}</span>
        </li>
      }
    </ul>
  `,
})
export class UiStatsColumns {
  readonly label = input.required<string>();
  readonly items = input.required<StatsColumnItem[]>();
  readonly height = input(96);
  /** Chave da coluna destacada (ex.: mês mais ativo). */
  readonly highlightKey = input<string | null>(null);

  readonly rows = computed(() => {
    const items = this.items();
    const max = Math.max(0, ...items.map((item) => item.value));
    return items.map((item) => ({
      ...item,
      percent: barPercent(item.value, max),
      highlight: item.key === this.highlightKey(),
    }));
  });
}

/** Cores semânticas das fatias: só tokens do tema, nos dois modos. */
export type StatsTone =
  | 'primary'
  | 'primary-dark'
  | 'primary-light'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

/** Classes completas (o Tailwind só gera o que aparece escrito). */
const TONE_CLASSES: Record<StatsTone, { bg: string; fill: string; stroke: string }> = {
  primary: { bg: 'bg-blue-9', fill: 'fill-blue-9', stroke: 'stroke-blue-9' },
  'primary-dark': { bg: 'bg-blue-11', fill: 'fill-blue-11', stroke: 'stroke-blue-11' },
  'primary-light': { bg: 'bg-blue-6', fill: 'fill-blue-6', stroke: 'stroke-blue-6' },
  success: { bg: 'bg-success', fill: 'fill-success', stroke: 'stroke-success' },
  warning: { bg: 'bg-warning', fill: 'fill-warning', stroke: 'stroke-warning' },
  danger: { bg: 'bg-danger', fill: 'fill-danger', stroke: 'stroke-danger' },
  neutral: { bg: 'bg-gray-8', fill: 'fill-gray-8', stroke: 'stroke-gray-8' },
};

/** Ordem de cores quando a fatia não traz uma: contraste entre vizinhas. */
const AUTO_TONES: StatsTone[] = [
  'primary',
  'success',
  'warning',
  'primary-dark',
  'neutral',
  'primary-light',
];

export interface StatsSliceItem {
  key: string;
  label: string;
  value: number;
  tone?: StatsTone;
}

interface SliceRow {
  key: string;
  label: string;
  value: number;
  display: string;
  percent: number;
  percentLabel: string;
  start: number;
  classes: { bg: string; fill: string; stroke: string };
}

function buildSlices(
  items: StatsSliceItem[],
  maxSlices: number,
  fixedTones: boolean,
): { rows: SliceRow[]; total: number; summary: string } {
  let list = items.filter((item) => item.value > 0);
  if (!fixedTones && list.length > maxSlices) {
    const rest = list.slice(maxSlices - 1);
    list = [
      ...list.slice(0, maxSlices - 1),
      {
        key: '__others',
        label: 'Outros',
        value: rest.reduce((sum, item) => sum + item.value, 0),
        tone: 'neutral',
      },
    ];
  }
  const total = list.reduce((sum, item) => sum + item.value, 0);
  let start = 0;
  const rows = list.map((item, index) => {
    const percent = total ? (item.value / total) * 100 : 0;
    const row: SliceRow = {
      key: item.key,
      label: item.label,
      value: item.value,
      display: formatCount(item.value),
      percent,
      percentLabel: formatPercent(item.value, total),
      start,
      classes: TONE_CLASSES[item.tone ?? AUTO_TONES[index % AUTO_TONES.length]],
    };
    start += percent;
    return row;
  });
  const summary = rows
    .map((row) => `${row.label} ${row.display} (${row.percentLabel})`)
    .join(', ');
  return { rows, total, summary };
}

/**
 * Barra única 100% empilhada: responde "como o todo se divide?" quando há
 * poucas categorias fixas (status da biblioteca). A legenda visível é também
 * a alternativa em texto do gráfico.
 */
@Component({
  selector: 'ui-stats-stacked-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-3 px-4 pb-4 pt-2">
      <svg
        role="img"
        [attr.aria-label]="label() + ': ' + (data().summary || 'sem dados')"
        viewBox="0 0 100 1"
        preserveAspectRatio="none"
        class="h-3 w-full overflow-hidden rounded-full bg-gray-3"
      >
        @for (row of data().rows; track row.key) {
          <rect
            [attr.x]="row.start"
            y="0"
            [attr.width]="row.percent"
            height="1"
            class="stroke-gray-1 [vector-effect:non-scaling-stroke]"
            [class]="row.classes.fill"
            stroke-width="1.5"
          />
        }
      </svg>
      <ul class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4" [attr.aria-label]="label()">
        @for (row of data().rows; track row.key) {
          <li class="flex min-w-0 flex-col">
            <span class="flex items-center gap-2 text-gray-11">
              <span class="h-2 w-2 shrink-0 rounded-full" [class]="row.classes.bg" aria-hidden="true"></span>
              <span class="truncate">{{ row.label }}</span>
            </span>
            <span class="tabular-nums text-gray-12">
              {{ row.display }}
              <span class="text-xs text-gray-10">{{ row.percentLabel }}</span>
            </span>
          </li>
        }
      </ul>
    </div>
  `,
})
export class UiStatsStackedBar {
  readonly label = input.required<string>();
  readonly items = input.required<StatsSliceItem[]>();

  readonly data = computed(() => buildSlices(this.items(), 99, true));
}

/**
 * Rosca: proporção entre poucas categorias abertas (plataformas). Passa de
 * `maxSlices`, o restante vira "Outros". O total fica no centro e a legenda
 * ao lado traz cada valor em texto.
 */
@Component({
  selector: 'ui-stats-donut',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-col items-center gap-4 px-4 pb-4 pt-2 sm:flex-row sm:gap-6">
      <div class="relative h-36 w-36 shrink-0">
        <svg
          role="img"
          [attr.aria-label]="label() + ': ' + (data().summary || 'sem dados')"
          viewBox="0 0 42 42"
          class="h-full w-full -rotate-90"
        >
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke-width="5" class="stroke-gray-3" />
          @for (row of data().rows; track row.key) {
            <circle
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke-width="5"
              pathLength="100"
              [attr.stroke-dasharray]="dash(row)"
              [attr.stroke-dashoffset]="-row.start"
              [class]="row.classes.stroke"
            />
          }
        </svg>
        <div
          class="absolute inset-0 flex flex-col items-center justify-center leading-tight"
          aria-hidden="true"
        >
          <span class="text-2xl tabular-nums text-gray-12">{{ totalLabel() }}</span>
          @if (centerLabel(); as caption) {
            <span class="text-xs text-gray-11">{{ caption }}</span>
          }
        </div>
      </div>
      <ul class="flex w-full min-w-0 flex-1 flex-col divide-y divide-gray-6 text-sm" [attr.aria-label]="label()">
        @for (row of data().rows; track row.key) {
          <li class="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 py-2">
            <span class="h-2.5 w-2.5 rounded-full" [class]="row.classes.bg" aria-hidden="true"></span>
            <span class="truncate text-gray-12" [attr.title]="row.label">{{ row.label }}</span>
            <span class="text-right tabular-nums text-gray-12">{{ row.display }}</span>
            <span class="w-10 text-right text-xs tabular-nums text-gray-10">{{ row.percentLabel }}</span>
          </li>
        }
      </ul>
    </div>
  `,
})
export class UiStatsDonut {
  readonly label = input.required<string>();
  readonly items = input.required<StatsSliceItem[]>();
  readonly maxSlices = input(6);
  /** Legenda curta sob o total, no centro (ex.: "jogos"). */
  readonly centerLabel = input<string | null>(null);

  readonly data = computed(() => buildSlices(this.items(), this.maxSlices(), false));
  readonly totalLabel = computed(() => formatCount(this.data().total));

  /** Comprimento do arco (em % do círculo), com uma folga entre fatias. */
  dash(row: { percent: number }): string {
    const gap = this.data().rows.length > 1 ? 0.8 : 0;
    const length = Math.max(0, row.percent - gap);
    return `${length} ${100 - length}`;
  }
}

export interface StatsPoint {
  key: string;
  /** Rótulo curto no eixo (ex.: "2026"). */
  label: string;
  value: number;
  /** Frase completa lida pelo leitor de tela. */
  description: string;
}

/** Faixa vertical (em %) usada pelo traçado: sobra espaço para o rótulo do pico. */
const LINE_TOP = 18;
const LINE_BASE = 92;

/**
 * Área com linha e pontos: responde "como evoluiu ao longo do tempo?". O
 * traçado é SVG esticado; pontos e textos são HTML para não distorcer.
 */
@Component({
  selector: 'ui-stats-line',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="px-4 pb-4 pt-2">
      <div class="relative w-full" [style.height.px]="height()">
        <svg
          role="img"
          [attr.aria-label]="summary()"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          class="absolute inset-0 h-full w-full overflow-visible"
        >
          <line
            x1="0"
            [attr.y1]="base"
            x2="100"
            [attr.y2]="base"
            class="stroke-gray-6 [vector-effect:non-scaling-stroke]"
            stroke-width="1"
          />
          @if (shape().area) {
            <path [attr.d]="shape().area" class="fill-blue-9/15" />
            <path
              [attr.d]="shape().line"
              fill="none"
              stroke-width="2"
              stroke-linejoin="round"
              class="stroke-blue-9 [vector-effect:non-scaling-stroke]"
            />
          }
        </svg>
        @for (point of shape().points; track point.key) {
          <span
            class="absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-gray-1 bg-blue-9"
            [style.left.%]="point.x"
            [style.bottom.%]="100 - point.y"
            aria-hidden="true"
          ></span>
          @if (showValues()) {
            <span
              class="absolute -translate-x-1/2 text-[11px] leading-4 tabular-nums text-gray-11"
              [style.left.%]="point.x"
              [style.bottom]="'calc(' + (100 - point.y) + '% + 10px)'"
              aria-hidden="true"
            >
              {{ point.value }}
            </span>
          }
        }
      </div>
      <div
        class="mt-1 grid gap-1 text-xs text-gray-11"
        [style.gridTemplateColumns]="'repeat(' + items().length + ', minmax(0, 1fr))'"
        aria-hidden="true"
      >
        @for (point of shape().points; track point.key; let position = $index) {
          <span class="truncate text-center">{{ position % step() === 0 ? point.label : '' }}</span>
        }
      </div>
      <ul class="sr-only" [attr.aria-label]="label()">
        @for (item of items(); track item.key) {
          <li>{{ item.description }}</li>
        }
      </ul>
    </div>
  `,
})
export class UiStatsLine {
  readonly label = input.required<string>();
  readonly items = input.required<StatsPoint[]>();
  readonly height = input(104);

  readonly base = LINE_BASE;
  readonly step = computed(() => Math.max(1, Math.ceil(this.items().length / 8)));
  readonly showValues = computed(() => this.items().length <= 8);

  readonly shape = computed(() => {
    const items = this.items();
    const max = Math.max(0, ...items.map((item) => item.value));
    const points = items.map((item, index) => ({
      key: item.key,
      label: item.label,
      value: item.value,
      x: ((index + 0.5) / items.length) * 100,
      y: max ? LINE_BASE - (item.value / max) * (LINE_BASE - LINE_TOP) : LINE_BASE,
    }));
    if (points.length < 2) return { points, line: '', area: '' };
    const line = points
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    const area = `${line} L${last.x.toFixed(2)},${LINE_BASE} L${first.x.toFixed(2)},${LINE_BASE} Z`;
    return { points, line, area };
  });

  readonly summary = computed(() => {
    const items = this.items();
    if (!items.length) return `${this.label()}: sem dados`;
    const peak = items.reduce((best, item) => (item.value > best.value ? item : best));
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const range =
      items.length > 1
        ? `de ${items[0].label} a ${items[items.length - 1].label}`
        : items[0].label;
    return `${this.label()}: ${range}, total ${formatCount(total)}, pico de ${formatCount(peak.value)} em ${peak.label}`;
  });
}
