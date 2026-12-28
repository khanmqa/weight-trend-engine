const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utc = Date.UTC(year, month - 1, day);
  const dt = new Date(utc);
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function assertIsoDate(value: string): void {
  if (!isIsoDate(value)) {
    throw new Error(`expected civil YYYY-MM-DD date, got ${JSON.stringify(value)}`);
  }
}

/** Civil-date arithmetic in UTC so local timezones cannot shift the day. */
export function addIsoDays(iso: string, days: number): string {
  assertIsoDate(iso);
  const m = ISO_DATE.exec(iso);
  if (!m) throw new Error(`expected civil YYYY-MM-DD date, got ${JSON.stringify(iso)}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}
