/** 'YYYY-MM' → 그 달의 KST 경계 [start, end). */
export function kstMonthRange(month: string): { start: Date; end: Date } {
  const m = month.match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error(`month 형식은 YYYY-MM 입니다: ${month}`);
  const [y, mo] = [Number(m[1]), Number(m[2])];
  return { start: new Date(Date.UTC(y, mo - 1, 1, -9)), end: new Date(Date.UTC(y, mo, 1, -9)) };
}

/** Date → KST 'YYYY-MM-DD'. */
export function kstDate(d: Date): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
