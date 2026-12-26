import { describe, expect, it } from 'vitest';
import { matchCategory, MatchTarget, RuleLike } from '../src/ledger/category-matcher';

const tx = (over: Partial<MatchTarget>): MatchTarget => ({ merchant: '홍길동', amount: -120000, book: '개인', sourceCategory: '이체/이체', counterBook: null, ...over });
const rule = (over: Partial<RuleLike>): RuleLike => ({ pattern: '홍길동', matchType: 'contains', categoryId: 1, priority: 0, ...over });

describe('규칙 조건', () => {
  it('금액으로 같은 사람의 이체를 나눈다', () => {
    const rules = [rule({ categoryId: 1, minAmount: 120000, maxAmount: 120000 }), rule({ categoryId: 2, minAmount: 60000, maxAmount: 60000 })];
    expect([-120000, -60000, -70000].map((amount) => matchCategory(tx({ amount }), rules))).toEqual([1, 2, null]);
  });
  it('방향·장부·원본 분류가 다르면 맞지 않는다', () => {
    const rules = [rule({ direction: 'out', book: '개인', sourcePrefix: '이체/' })];
    expect(matchCategory(tx({}), rules)).toBe(1);
    expect(matchCategory(tx({ amount: 120000 }), rules)).toBeNull();
    expect(matchCategory(tx({ book: '사이드' }), rules)).toBeNull();
    expect(matchCategory(tx({ sourceCategory: '지출/식비' }), rules)).toBeNull();
    expect(matchCategory(tx({ sourceCategory: null }), rules)).toBeNull();
  });
});
