import type { GameplaySession } from './gameplay-sessions.types';
import { SESSION_ACTIVE_WINDOW_MS } from './session-form.utils';

export interface SessionCalendarOptions {
  /** Endereço absoluto da Jogatina no Zetho. */
  sessionUrl: string;
  /** Domínio usado no UID do evento (estável para reimportar atualizações). */
  host: string;
  /** Só passe o link de voz para quem pode vê-lo (anfitrião e confirmados). */
  includeVoiceUrl?: boolean;
  now?: Date;
}

/** Endereço da Jogatina: página pública ou, se privada, o detalhe na lista. */
export function sessionShareUrl(
  origin: string,
  session: Pick<GameplaySession, '$id' | 'privacy'>,
): string {
  const id = encodeURIComponent(session.$id);
  return session.privacy === 'public'
    ? `${origin}/jogatina/${id}`
    : `${origin}/sessions?id=${id}`;
}

/**
 * Gera um arquivo iCalendar (RFC 5545) com título, horário (início + janela
 * em andamento), descrição, link da Jogatina, link de voz quando permitido e
 * um alarme 1 hora antes.
 */
export function buildSessionIcs(
  session: Pick<
    GameplaySession,
    | '$id'
    | 'title'
    | 'gameName'
    | 'description'
    | 'scheduledAt'
    | 'voiceUrl'
    | 'status'
  >,
  options: SessionCalendarOptions,
): string {
  const start = new Date(session.scheduledAt);
  const end = new Date(start.getTime() + SESSION_ACTIVE_WINDOW_MS);
  const voiceUrl = options.includeVoiceUrl ? session.voiceUrl || '' : '';
  const summary = `${session.title} · ${session.gameName}`;
  const description = [
    `Jogatina de ${session.gameName} no Zetho.`,
    session.description?.trim() || '',
    voiceUrl ? `Canal de voz: ${voiceUrl}` : '',
    `Detalhes: ${options.sessionUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zetho//Jogatinas//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:jogatina-${sanitizeUidPart(session.$id)}@${sanitizeUidPart(options.host) || 'zetho'}`,
    `DTSTAMP:${formatUtc(options.now ?? new Date())}`,
    `DTSTART:${formatUtc(start)}`,
    `DTEND:${formatUtc(end)}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `LOCATION:${escapeText(voiceUrl || options.sessionUrl)}`,
    `URL:${options.sessionUrl}`,
    `STATUS:${session.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(summary)}`,
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Baixa o .ics no navegador. Não faz nada fora dele (SSR). */
export function downloadSessionIcs(fileBaseName: string, ics: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `${slugify(fileBaseName) || 'jogatina'}.ics`;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
  return true;
}

function formatUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function sanitizeUidPart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '');
}

/** Dobra linhas com mais de 75 octetos (UTF-8), sem partir caracteres. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const charSize = encoder.encode(char).length;
    const limit = parts.length ? 74 : 75; // continuação começa com espaço
    if (size + charSize > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += charSize;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
