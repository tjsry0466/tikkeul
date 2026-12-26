export type AccountKind = 'credit_card' | 'check_card' | 'bank' | 'other';

export interface Account {
  id: number;
  name: string;
  kind: AccountKind;
  institution: string;
  book: string;
}

export interface Category {
  id: number;
  name: string;
  kind: 'expense' | 'income' | 'transfer';
}

export interface Transaction {
  id: number;
  occurredAt: string;
  amount: number;
  merchantRaw: string;
  isCancel: boolean;
  installmentMonths: number | null;
  accountName: string;
  categoryId: number | null;
  categoryName: string | null;
  categorySource: 'rule' | 'manual' | 'source' | null;
}

export interface CategoryTotal {
  categoryId: number | null;
  name: string;
  kind: Category['kind'] | null;
  total: number;
  count: number;
}

export interface MonthlyReport {
  month: string;
  expense: number;
  income: number;
  byCategory: CategoryTotal[];
}

export interface ImportSummary {
  parserKey: string;
  rowCount: number;
  insertedCount: number;
  duplicateCount: number;
  parsedTotal: number;
  statementTotal: number | null;
  totalMatches: boolean | null;
  monthlyChecks: { month: string; checked: number; mismatched: string[] }[] | null;
  missingCount: number;
  periodStart: string | null;
  periodEnd: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly preview?: string[][],
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, redirect: 'manual' });
  // 운영은 oauth2-proxy(Authentik) 뒤다. 세션이 끝나면 /api 도 로그인 페이지로 302 한다.
  // fetch 가 그 302 를 따라가면 다른 출처라 조용히 실패하므로, 화면째 로그인으로 보낸다.
  if (res.type === 'opaqueredirect' || res.status === 401) {
    location.assign(`/oauth2/start?rd=${encodeURIComponent(location.pathname + location.search)}`);
    throw new ApiError('로그인이 필요합니다');
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new ApiError(body?.message ?? `요청 실패 (${res.status})`, body?.preview);
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const api = {
  accounts: () => call<Account[]>('/accounts'),
  createAccount: (a: Omit<Account, 'id' | 'book'>) => call<Account>('/accounts', json('POST', a)),
  setBook: (id: number, book: string) => call<Account>(`/accounts/${id}/book`, json('PATCH', { book })),
  categories: () => call<Category[]>('/categories'),
  transactions: (month: string, book: string) =>
    call<Transaction[]>(`/transactions?month=${month}&book=${encodeURIComponent(book)}`),
  setCategory: (id: number, categoryId: number | null, saveRule: boolean) =>
    call<Transaction>(`/transactions/${id}/category`, json('PATCH', { categoryId, saveRule })),
  report: (month: string, book: string) =>
    call<MonthlyReport>(`/reports/monthly?month=${month}&book=${encodeURIComponent(book)}`),
  upload: (accountId: number | null, file: File, password: string) => {
    const form = new FormData();
    if (accountId !== null) form.append('accountId', String(accountId));
    if (password) form.append('password', password);
    form.append('file', file);
    return call<ImportSummary>('/imports', { method: 'POST', body: form });
  },
};

export const won = (n: number): string => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('ko-KR')}원`;

export function currentMonth(): string {
  const kst = new Date(Date.now() + 9 * 3600_000);
  return kst.toISOString().slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
