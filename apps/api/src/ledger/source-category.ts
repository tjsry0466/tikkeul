/** 뱅크샐러드 «타입/대분류» → 티끌 분류 이름. */
const MAP: Record<string, string> = {
  '지출/식비': '식비',
  '지출/카페/간식': '카페·간식',
  '지출/교통': '교통',
  '지출/자동차': '교통',
  '지출/온라인쇼핑': '쇼핑',
  '지출/패션/쇼핑': '쇼핑',
  '지출/생활': '생활',
  '지출/주거/통신': '주거·통신',
  '지출/의료/건강': '의료',
  '지출/문화/여가': '문화·여가',
  '지출/뷰티/미용': '뷰티·미용',
  '지출/여행/숙박': '여행·숙박',
  '지출/술/유흥': '술·유흥',
  '지출/금융': '금융',
  '이체/카드대금': '카드대금',
  '이체/내계좌이체': '내 계좌 이체',
  '이체/현금': '내 계좌 이체',
  '이체/투자': '투자·저축',
  '이체/저축': '투자·저축',
  '이체/이체': '타인 이체',
};

/** 처음 보는 대분류도 타입은 지킨다 — 이체가 지출 합계로 새지 않게. */
const FALLBACK: Record<string, string> = { 지출: '기타 지출', 수입: '기타 수입', 이체: '미확인 이체' };

export function sourceCategoryName(sourceCategory: string | null | undefined): string | null {
  if (!sourceCategory) return null;
  return MAP[sourceCategory] ?? FALLBACK[sourceCategory.split('/')[0]] ?? null;
}
