export interface RuleLike {
  pattern: string;
  matchType: 'contains' | 'regex';
  categoryId: number;
  priority: number;
  direction?: 'in' | 'out' | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  book?: string | null;
  sourcePrefix?: string | null;
  counterBook?: string | null;
}

export interface MatchTarget {
  merchant: string;
  amount: number;
  book: string;
  sourceCategory: string | null;
  /** 다른 장부와 주고받은 이체면 상대 장부. */
  counterBook: string | null;
}

/** 거래에 맞는 첫 규칙의 분류. priority 큰 순, 같으면 긴 패턴 먼저. */
export function matchCategory(target: MatchTarget, rules: readonly RuleLike[]): number | null {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority || b.pattern.length - a.pattern.length);
  return sorted.find((r) => conditionsMet(target, r) && patternMatches(target.merchant, r))?.categoryId ?? null;
}

function conditionsMet(t: MatchTarget, r: RuleLike): boolean {
  const abs = Math.abs(t.amount);
  if (r.direction === 'out' && t.amount >= 0) return false;
  if (r.direction === 'in' && t.amount <= 0) return false;
  if (r.minAmount != null && abs < r.minAmount) return false;
  if (r.maxAmount != null && abs > r.maxAmount) return false;
  if (r.book && r.book !== t.book) return false;
  if (r.counterBook && r.counterBook !== t.counterBook) return false;
  return !r.sourcePrefix || (t.sourceCategory ?? '').startsWith(r.sourcePrefix);
}

function patternMatches(merchant: string, r: RuleLike): boolean {
  if (r.matchType === 'contains') return merchant.toLowerCase().includes(r.pattern.toLowerCase());
  try {
    return new RegExp(r.pattern, 'i').test(merchant);
  } catch {
    return false; // 깨진 정규식 규칙은 건너뛴다
  }
}
