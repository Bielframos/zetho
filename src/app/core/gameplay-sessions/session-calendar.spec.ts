import { buildSessionIcs, sessionShareUrl } from './session-calendar';
import { checkVoiceUrl } from './session-form.utils';

describe('Calendário da Jogatina (.ics)', () => {
  const session = {
    $id: 'session-1',
    title: 'Raid, de sábado; com amigos',
    gameName: 'Destiny 2',
    description:
      'Traga café.\nVamos tentar a raid inteira, sem pressa e com muita paciência para os iniciantes que chegarem.',
    scheduledAt: '2026-12-05T23:00:00.000Z',
    voiceUrl: 'https://discord.gg/zetho',
    status: 'scheduled' as const,
  };
  const options = {
    sessionUrl: 'https://exemplo.test/jogatina/session-1',
    host: 'exemplo.test',
    now: new Date('2026-11-30T12:00:00.000Z'),
  };

  function unfold(ics: string) {
    return ics.replace(/\r\n /g, '');
  }

  it('gera um VCALENDAR válido com título, horário e link da sessão', () => {
    const ics = buildSessionIcs(session, options);
    const text = unfold(ics);

    expect(ics.endsWith('\r\n')).toBeTrue();
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
    expect(text).toContain('VERSION:2.0');
    expect(text).toContain('BEGIN:VEVENT');
    expect(text).toContain('END:VEVENT');
    expect(text).toContain('END:VCALENDAR');
    expect(text).toContain('UID:jogatina-session-1@exemplo.test');
    expect(text).toContain('DTSTAMP:20261130T120000Z');
    expect(text).toContain('DTSTART:20261205T230000Z');
    expect(text).toContain('DTEND:20261206T020000Z');
    expect(text).toContain(
      'SUMMARY:Raid\\, de sábado\\; com amigos · Destiny 2',
    );
    expect(text).toContain('URL:https://exemplo.test/jogatina/session-1');
    expect(text).toContain('Traga café.\\n');
    expect(text).toContain('TRIGGER:-PT1H');
  });

  it('só inclui o link de voz quando pedido', () => {
    const withoutVoice = unfold(buildSessionIcs(session, options));
    const withVoice = unfold(
      buildSessionIcs(session, { ...options, includeVoiceUrl: true }),
    );

    expect(withoutVoice).not.toContain('discord.gg');
    expect(withoutVoice).toContain(
      'LOCATION:https://exemplo.test/jogatina/session-1',
    );
    expect(withVoice).toContain('LOCATION:https://discord.gg/zetho');
    expect(withVoice).toContain('Canal de voz: https://discord.gg/zetho');
  });

  it('dobra linhas longas em até 75 octetos sem quebrar caracteres', () => {
    const ics = buildSessionIcs(
      { ...session, description: 'ação '.repeat(80) },
      options,
    );
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(unfold(ics)).toContain('ação ação');
  });

  it('aponta privadas para o detalhe na lista, e públicas para a página', () => {
    expect(
      sessionShareUrl('https://exemplo.test', { $id: 'a b', privacy: 'public' }),
    ).toBe('https://exemplo.test/jogatina/a%20b');
    expect(
      sessionShareUrl('https://exemplo.test', { $id: 'x', privacy: 'closed' }),
    ).toBe('https://exemplo.test/sessions?id=x');
  });
});

describe('Validação do link de voz', () => {
  it('aceita https e vazio; recusa outros esquemas e credenciais', () => {
    expect(checkVoiceUrl(' https://discord.gg/abc ')).toEqual({
      ok: true,
      value: 'https://discord.gg/abc',
    });
    expect(checkVoiceUrl('')).toEqual({ ok: true, value: null });
    for (const value of [
      'http://discord.gg/abc',
      'javascript:alert(1)',
      'discord.gg/abc',
      'https://user:senha@discord.gg/abc',
    ]) {
      expect(checkVoiceUrl(value).ok).withContext(value).toBeFalse();
    }
  });
});
