/** Dates are local calendar days (YYYY-MM-DD). Formatting pins UTC on both
 *  ends so the day never shifts with the server's timezone. */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

/** "2026-12-20" → "2026-12". */
export const monthOf = (day: string) => day.slice(0, 7);
