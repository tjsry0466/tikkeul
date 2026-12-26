import { categories } from './schema';

type NewCategory = typeof categories.$inferInsert;

/** 처음 한 번 넣는 기본 분류. 이름이 같으면 건너뛴다. */
export const DEFAULT_CATEGORIES: NewCategory[] = [
  { name: '식비', kind: 'expense' },
  { name: '카페·간식', kind: 'expense' },
  { name: '교통', kind: 'expense' },
  { name: '쇼핑', kind: 'expense' },
  { name: '상품권·선불', kind: 'expense' },
  { name: '생활', kind: 'expense' },
  { name: '주거·통신', kind: 'expense' },
  { name: '의료', kind: 'expense' },
  { name: '문화·여가', kind: 'expense' },
  { name: '구독', kind: 'expense' },
  { name: '뷰티·미용', kind: 'expense' },
  { name: '여행·숙박', kind: 'expense' },
  { name: '술·유흥', kind: 'expense' },
  { name: '금융', kind: 'expense' },
  { name: '사람 정산', kind: 'expense' },
  { name: '자동차 대출', kind: 'expense' },
  { name: 'AI·서버', kind: 'expense' },
  { name: '광고', kind: 'expense' },
  { name: '사업비', kind: 'expense' },
  { name: '기타 지출', kind: 'expense' },
  { name: '급여', kind: 'income' },
  { name: '부수입', kind: 'income' },
  { name: '기타 수입', kind: 'income' },
  { name: '카드대금', kind: 'transfer' },
  { name: '내 계좌 이체', kind: 'transfer' },
  { name: '투자·저축', kind: 'transfer' },
  { name: '타인 이체', kind: 'transfer' },
  { name: '사업 대납·정산', kind: 'transfer' },
  { name: '확인 필요', kind: 'transfer' },
  { name: '미확인 이체', kind: 'transfer' },
];
