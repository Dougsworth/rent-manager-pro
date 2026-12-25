/** Dates as YYYY-MM-DD strings, plus the days we are allowed to message people. */

export const toIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Noon, so no time zone or clock change can move the day. */
export const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const addDays = (iso: string, days: number): string => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
};

export const daysBetween = (from: string, to: string): number =>
  Math.round((fromIso(to).getTime() - fromIso(from).getTime()) / 86400000);

function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return new Date(year, month - 1, ((h + l - 7 * m + 114) % 31) + 1, 12);
}

/** Jamaican public holidays for a year, with the Monday off when one lands on a Sunday. */
export function holidays(year: number): Set<string> {
  const out = new Set<string>();
  const fixed: [number, number][] = [[1, 1], [5, 23], [8, 1], [8, 6], [12, 25], [12, 26]];
  for (const [m, d] of fixed) {
    const day = new Date(year, m - 1, d, 12);
    out.add(toIso(day));
    // Labour Day also moves to Monday from a Saturday.
    if (day.getDay() === 0) out.add(addDays(toIso(day), 1));
    if (m === 5 && day.getDay() === 6) out.add(addDays(toIso(day), 2));
  }
  const easter = toIso(easterSunday(year));
  out.add(addDays(easter, -46)); // Ash Wednesday
  out.add(addDays(easter, -2)); // Good Friday
  out.add(addDays(easter, 1)); // Easter Monday
  const october = new Date(year, 9, 1, 12);
  const firstMonday = 1 + ((8 - october.getDay()) % 7);
  out.add(toIso(new Date(year, 9, firstMonday + 14, 12))); // National Heroes Day
  return out;
}

export function isWorkday(iso: string): boolean {
  const d = fromIso(iso);
  return d.getDay() !== 0 && d.getDay() !== 6 && !holidays(d.getFullYear()).has(iso);
}

/** This day if it is a working day, otherwise the next one. */
export function nextWorkday(iso: string): string {
  let day = iso;
  while (!isWorkday(day)) day = addDays(day, 1);
  return day;
}

/** "Mon 28 Dec", with the year only when it is more than six months away. */
export function sayDate(iso: string, today?: string): string {
  const d = fromIso(iso);
  const near = !today || Math.abs(daysBetween(today, iso)) < 183;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(near ? {} : { year: 'numeric' }) }).replace(',', '');
}

/** "28 December" for use inside a message. */
export const longDate = (iso: string): string =>
  fromIso(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
