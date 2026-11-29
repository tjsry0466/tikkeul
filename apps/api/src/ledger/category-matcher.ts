export interface RuleLike {
  pattern: string;
  matchType: 'contains' | 'regex';
  categoryId: number;
  priority: number;
}

/** 가맹점명에 맞는 첫 규칙의 분류. priority 큰 순, 같으면 긴 패턴 먼저. */
export function matchCategory(merchant: string, rules: readonly RuleLike[]): number | null {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority || b.pattern.length - a.pattern.length);
  const m = merchant.toLowerCase();
  for (const r of sorted) {
    if (r.matchType === 'contains' && m.includes(r.pattern.toLowerCase())) return r.categoryId;
    if (r.matchType === 'regex') {
      try {
        if (new RegExp(r.pattern, 'i').test(merchant)) return r.categoryId;
      } catch {
        // 깨진 정규식 규칙은 건너뛴다
      }
    }
  }
  return null;
}
