import { describe, expect, it } from 'vitest';
import { findHeaderRow, parseKrw, parseKstDateTime } from '../src/import/parsers/table-utils';

describe('parseKrw', () => {
  it.each([
    ['12,500', 12500],
    ['-1,000', -1000],
    ['(1,000)', -1000],
    ['3,000원', 3000],
    ['', null],
    ['-', null],
    ['abc', null],
  ])('%s → %s', (input: string, expected: number | null) => {
    expect(parseKrw(input)).toBe(expected);
  });
});

describe('parseKstDateTime', () => {
  it('날짜만 있으면 KST 자정', () => {
    expect(parseKstDateTime('2026.11.03')?.toISOString()).toBe('2026-11-02T15:00:00.000Z');
  });
  it.each(['2026-11-03 12:30', '2026/11/03 12:30:00', '26.11.03 12:30'])('%s → 같은 시각', (s: string) => {
    expect(parseKstDateTime(s)?.toISOString()).toBe('2026-11-03T03:30:00.000Z');
  });
  it('구분자 없는 20261103', () => {
    expect(parseKstDateTime('20261103')?.toISOString()).toBe('2026-11-02T15:00:00.000Z');
  });
  it.each(['2026.13.01', '합계', ''])('%s → null', (s: string) => {
    expect(parseKstDateTime(s)).toBeNull();
  });
});

describe('findHeaderRow', () => {
  it('제목·빈 줄 아래 머리글을 찾는다(공백 무시)', () => {
    const rows: string[][] = [['제목'], [], ['이용 일자', '가맹점', '금액']];
    expect(findHeaderRow(rows, ['이용일자', '금액'])).toBe(2);
    expect(findHeaderRow(rows, ['없는열'])).toBe(-1);
  });
});
