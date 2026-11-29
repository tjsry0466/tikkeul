import { createHash } from 'node:crypto';
import type { ParsedTransaction } from './parsers/statement-parser';

/**
 * 거래마다 중복 판정 키를 만든다.
 * 같은 시각·금액·가맹점 거래가 한 파일에 두 번 있으면(커피 두 잔 따로 결제) 진짜 두 건이다.
 * 그래서 같은 기본 키가 몇 번째인지(#n)를 붙인다. 기간이 겹치는 파일을 다시 넣어도
 * n번째는 같은 n번째로 맞춰져 두 번 들어가지 않는다.
 */
export function dedupeKeys(accountId: number, txs: readonly ParsedTransaction[]): string[] {
  const seen = new Map<string, number>();
  return txs.map((t) => {
    const base = [accountId, t.occurredAt.toISOString(), t.amount, t.merchantRaw, t.approvalNo ?? ''].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return createHash('sha256').update(`${base}#${n}`).digest('hex');
  });
}
