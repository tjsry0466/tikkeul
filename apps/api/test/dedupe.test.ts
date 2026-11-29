import { describe, expect, it } from 'vitest';
import { dedupeKeys } from '../src/import/dedupe';
import type { ParsedTransaction } from '../src/import/parsers/statement-parser';

const tx = (sourceRow: number): ParsedTransaction => ({
  occurredAt: new Date('2026-11-03T00:00:00Z'),
  amount: -4500,
  merchantRaw: '스타벅스',
  isCancel: false,
  sourceRow,
});

describe('dedupeKeys', () => {
  it('한 파일 안의 똑같은 두 거래는 다른 키', () => {
    const [a, b] = dedupeKeys(1, [tx(0), tx(1)]);
    expect(a).not.toBe(b);
  });
  it('같은 거래를 다른 파일에서 다시 만들면 같은 키(행 번호 무관)', () => {
    expect(dedupeKeys(1, [tx(0), tx(1)])).toEqual(dedupeKeys(1, [tx(5), tx(9)]));
  });
  it('계좌가 다르면 다른 키', () => {
    expect(dedupeKeys(1, [tx(0)])[0]).not.toBe(dedupeKeys(2, [tx(0)])[0]);
  });
});
