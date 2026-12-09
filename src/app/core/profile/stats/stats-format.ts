const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export const MONTH_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const;

export function formatCount(value: number): string {
  return integer.format(value);
}

/** Minutos → texto curto: "45 min", "12 h", "1.240 h". */
export function formatPlaytime(minutes: number): string {
  if (!minutes || minutes <= 0) return '0 h';
  if (minutes < 60) return `${integer.format(minutes)} min`;
  return `${integer.format(Math.round(minutes / 60))} h`;
}

/** Valor por extenso para leitores de tela: "12 horas", "1 hora", "45 minutos". */
export function describePlaytime(minutes: number): string {
  if (!minutes || minutes <= 0) return 'nenhuma hora';
  if (minutes < 60)
    return `${integer.format(minutes)} ${minutes === 1 ? 'minuto' : 'minutos'}`;
  const hours = Math.round(minutes / 60);
  return `${integer.format(hours)} ${hours === 1 ? 'hora' : 'horas'}`;
}

export function formatRating(value: number): string {
  return oneDecimal.format(value);
}

/** Nota da escala (0,5 a 5) como rótulo curto do histograma: "½", "1", "1½"… */
export function ratingLabel(value: number): string {
  const whole = Math.floor(value);
  const half = value - whole >= 0.5;
  if (!whole) return '½';
  return half ? `${whole}½` : String(whole);
}

/** Fração do total como texto curto: "42%", "<1%". */
export function formatPercent(value: number, total: number): string {
  if (!(value > 0) || !(total > 0)) return '0%';
  const percent = (value / total) * 100;
  return percent < 1 ? '<1%' : `${integer.format(Math.round(percent))}%`;
}

export function plural(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/**
 * Largura de uma barra em porcentagem do maior valor. Valores positivos
 * nunca somem (mínimo de 2%) e o maior sempre ocupa 100%.
 */
export function barPercent(value: number, max: number): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.max(2, Math.round((value / max) * 100));
}

/** "AAAA-MM-DD" → "10 de março", sem conversão de fuso. */
export function formatDay(day: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!match) return '';
  return `${Number(match[3])} de ${MONTH_NAMES[Number(match[2]) - 1]}`;
}
