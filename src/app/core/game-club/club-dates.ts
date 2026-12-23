// O encerramento é exclusivo. Exibimos o último minuto aceito no horário do clube.
const zone = 'America/Sao_Paulo';
const shortDate = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  timeZone: zone,
});
const longDate = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  timeZone: zone,
});
const monthOnly = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  timeZone: zone,
});
const monthYear = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: zone,
});

export function day(iso: string, exclusive = false, long = false) {
  return (long ? longDate : shortDate)
    .format(Date.parse(iso) - Number(exclusive))
    .replace(/\.$/, '');
}

export function month(cycle: string, withYear = false) {
  const date = new Date(cycle + '-01T12:00:00Z');
  if (!withYear) return monthOnly.format(date);
  const name = monthYear.format(date);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
