/** 파서들이 같이 쓰는 표 다루기 도구. */

/** 필요한 열 이름이 모두 들어 있는 첫 행(머리글)의 번호. 없으면 -1. */
export function findHeaderRow(rows: string[][], required: readonly string[], scanLimit = 30): number {
  for (let i = 0; i < Math.min(rows.length, scanLimit); i++) {
    const cells = rows[i].map(normalizeHeader);
    if (required.every((name) => cells.includes(normalizeHeader(name)))) return i;
  }
  return -1;
}

/** 머리글 행에서 열 이름 → 열 번호. */
export function columnIndex(header: string[], name: string): number {
  return header.map(normalizeHeader).indexOf(normalizeHeader(name));
}

function normalizeHeader(s: string): string {
  return s.replace(/\s+/g, '');
}

/** '12,500' · '-1,000' · '(1,000)' · '1,000원' → 정수. 빈 칸·숫자 아님은 null. */
export function parseKrw(s: string): number | null {
  const t = s.replace(/[,\s원₩]/g, '');
  if (t === '' || t === '-') return null;
  const neg = /^\(.*\)$/.test(t);
  const n = Number(t.replace(/[()]/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(neg ? -n : n);
}

/**
 * '2026.11.03' · '2026-11-03 12:30' · '2026/11/03 12:30:45' · '20261103' · '26.11.03' → KST 시각.
 * 읽지 못하면 null.
 */
export function parseKstDateTime(s: string): Date | null {
  const m = s
    .trim()
    .match(/^(\d{2}|\d{4})[.\-/]?(\d{1,2})[.\-/]?(\d{1,2})\.?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const year = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
  const [mo, d, h, mi, se] = [m[2], m[3], m[4] ?? '0', m[5] ?? '0', m[6] ?? '0'].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  return new Date(Date.UTC(year, mo - 1, d, h - 9, mi, se));
}
