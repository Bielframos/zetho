import { TestBed } from '@angular/core/testing';
import {
  StatsPoint,
  StatsSliceItem,
  UiStatsDonut,
  UiStatsLine,
  UiStatsStackedBar,
} from './stats-charts';

const slices = (count: number): StatsSliceItem[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `k${i}`,
    label: `Item ${i + 1}`,
    value: count - i,
  }));

const points = (values: number[]): StatsPoint[] =>
  values.map((value, i) => ({
    key: String(2020 + i),
    label: String(2020 + i),
    value,
    description: `${2020 + i}: ${value} jogos zerados`,
  }));

function render<T>(type: new () => T, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs))
    fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('UiStatsStackedBar', () => {
  it('stays accessible with no data', () => {
    const el = render(UiStatsStackedBar, { label: 'Status', items: [] });
    expect(el.querySelector('svg')?.getAttribute('role')).toBe('img');
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe('Status: sem dados');
    expect(el.querySelectorAll('rect').length).toBe(0);
    expect(el.querySelectorAll('li').length).toBe(0);
  });

  it('draws one full segment for a single item and lists it in text', () => {
    const el = render(UiStatsStackedBar, {
      label: 'Status',
      items: [{ key: 'a', label: 'Zerados', value: 5, tone: 'success' }],
    });
    const rects = el.querySelectorAll('rect');
    expect(rects.length).toBe(1);
    expect(rects[0].getAttribute('width')).toBe('100');
    expect(el.querySelector('li')?.textContent).toContain('Zerados');
    expect(el.querySelector('li')?.textContent).toContain('100%');
  });

  it('skips empty slices in the bar but summarizes the rest', () => {
    const el = render(UiStatsStackedBar, {
      label: 'Status',
      items: [
        { key: 'a', label: 'Zerados', value: 3, tone: 'success' },
        { key: 'b', label: 'Jogando', value: 0, tone: 'primary' },
        { key: 'c', label: 'Na fila', value: 1, tone: 'neutral' },
      ],
    });
    expect(el.querySelectorAll('rect').length).toBe(2);
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Status: Zerados 3 (75%), Na fila 1 (25%)',
    );
  });
});

describe('UiStatsDonut', () => {
  it('renders only the track and a text summary with no data', () => {
    const el = render(UiStatsDonut, { label: 'Plataformas', items: [] });
    expect(el.querySelectorAll('circle').length).toBe(1);
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe('Plataformas: sem dados');
    expect(el.querySelectorAll('li').length).toBe(0);
  });

  it('fills the whole ring for a single item', () => {
    const el = render(UiStatsDonut, { label: 'Plataformas', items: slices(1) });
    const arcs = [...el.querySelectorAll('circle')].slice(1);
    expect(arcs.length).toBe(1);
    expect(arcs[0].getAttribute('stroke-dasharray')).toBe('100 0');
    expect(el.querySelectorAll('li').length).toBe(1);
  });

  it('groups what exceeds the slice limit into "Outros" and keeps every share in text', () => {
    const el = render(UiStatsDonut, { label: 'Plataformas', items: slices(10), maxSlices: 5 });
    const rows = [...el.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows.length).toBe(5);
    expect(rows[4]).toContain('Outros');
    // 10+9+8+7 = 34 listed; 6+5+4+3+2+1 = 21 grouped; total 55.
    expect(rows[4]).toContain('21');
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toContain('Outros 21');
  });
});

describe('UiStatsLine', () => {
  it('shows a text-only summary with no data', () => {
    const el = render(UiStatsLine, { label: 'Zerados por ano', items: [] });
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe('Zerados por ano: sem dados');
    expect(el.querySelectorAll('path').length).toBe(0);
  });

  it('draws a lone point without a line for a single item', () => {
    const el = render(UiStatsLine, { label: 'Zerados por ano', items: points([5]) });
    expect(el.querySelectorAll('path').length).toBe(0);
    expect(el.querySelectorAll('span.rounded-full').length).toBe(1);
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toContain('2020');
    expect(el.querySelector('ul.sr-only li')?.textContent).toContain('2020: 5 jogos zerados');
  });

  it('draws the area and line for a series and exposes every value as text', () => {
    const el = render(UiStatsLine, { label: 'Zerados por ano', items: points([1, 4, 2]) });
    expect(el.querySelectorAll('path').length).toBe(2);
    expect(el.querySelectorAll('ul.sr-only li').length).toBe(3);
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Zerados por ano: de 2020 a 2022, total 7, pico de 4 em 2021',
    );
  });

  it('thins out axis labels and value tags when there are many points', () => {
    const el = render(UiStatsLine, {
      label: 'Zerados por ano',
      items: points(Array.from({ length: 30 }, (_, i) => i % 7)),
    });
    const labels = [...el.querySelectorAll('div[aria-hidden="true"] > span')].filter(
      (span) => span.textContent!.trim() !== '',
    );
    expect(labels.length).toBeLessThan(30);
    expect(labels.length).toBeGreaterThan(2);
    expect(el.querySelectorAll('ul.sr-only li').length).toBe(30);
    // Sem etiquetas de valor acima dos pontos (só em séries curtas).
    expect(el.querySelectorAll('span.text-\\[11px\\]').length).toBe(0);
  });
});
