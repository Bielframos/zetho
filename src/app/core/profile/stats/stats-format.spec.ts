import { TestBed } from '@angular/core/testing';
import { UiStatsBarList, UiStatsColumns } from './stats-charts';
import {
  barPercent,
  describePlaytime,
  formatDay,
  formatPlaytime,
  ratingLabel,
} from './stats-format';

describe('stats-format', () => {
  it('formats playtime in minutes below one hour and rounded hours above', () => {
    expect(formatPlaytime(0)).toBe('0 h');
    expect(formatPlaytime(45)).toBe('45 min');
    expect(formatPlaytime(90)).toBe('2 h');
    expect(formatPlaytime(74_400)).toBe('1.240 h');
    expect(describePlaytime(60)).toBe('1 hora');
    expect(describePlaytime(1)).toBe('1 minuto');
  });

  it('keeps positive bars visible and scales the largest to 100%', () => {
    expect(barPercent(0, 10)).toBe(0);
    expect(barPercent(1, 1000)).toBe(2);
    expect(barPercent(10, 10)).toBe(100);
    expect(barPercent(5, 0)).toBe(0);
  });

  it('labels half-star ratings', () => {
    expect([0.5, 1, 3.5, 5].map(ratingLabel)).toEqual(['½', '1', '3½', '5']);
  });

  it('reads calendar days without time zone conversion', () => {
    expect(formatDay('2026-03-01')).toBe('1 de março');
    expect(formatDay(null)).toBe('');
  });
});

describe('stats charts', () => {
  it('exposes label and value as text, with the bar hidden from screen readers', () => {
    const fixture = TestBed.createComponent(UiStatsBarList);
    fixture.componentRef.setInput('label', 'Gêneros');
    fixture.componentRef.setInput('unit', ['jogo', 'jogos']);
    fixture.componentRef.setInput('items', [
      { key: 'rpg', label: 'RPG', value: 4 },
      { key: 'acao', label: 'Ação', value: 1 },
    ]);
    fixture.detectChanges();
    const list: HTMLElement = fixture.nativeElement.querySelector('ul');
    expect(list.getAttribute('aria-label')).toBe('Gêneros');
    const rows = [...list.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual(['RPG 4 jogos', 'Ação 1 jogo']);
    const bars = list.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span');
    expect(bars[0].style.width).toBe('100%');
    expect(bars[1].style.width).toBe('25%');
  });

  it('renders histogram columns with one sentence per column for screen readers', () => {
    const fixture = TestBed.createComponent(UiStatsColumns);
    fixture.componentRef.setInput('label', 'Notas');
    fixture.componentRef.setInput('items', [
      { key: '4', label: '4', value: 2, description: 'Nota 4,0: 2 avaliações' },
      { key: '5', label: '5', value: 0, description: 'Nota 5,0: 0 avaliações' },
    ]);
    fixture.componentRef.setInput('highlightKey', '4');
    fixture.detectChanges();
    const srOnly = [
      ...fixture.nativeElement.querySelectorAll('li .sr-only'),
    ].map((el: Element) => el.textContent!.trim());
    expect(srOnly).toEqual(['Nota 4,0: 2 avaliações', 'Nota 5,0: 0 avaliações']);
    expect(fixture.nativeElement.querySelector('.bg-warning')).not.toBeNull();
  });
});
