import { useEffect, useState } from 'react';
import { api, Category, Transaction, won } from '../api';

interface Props {
  month: string;
  book: string;
  version: number;
  categories: Category[];
  onChanged: () => void;
}

export function TransactionsView({ month, book, version, categories, onChanged }: Props) {
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyUncategorized, setOnlyUncategorized] = useState(false);
  const [saveRule, setSaveRule] = useState(true);

  useEffect(() => {
    setError(null);
    api.transactions(month, book).then(setRows).catch((e: Error) => setError(e.message));
  }, [month, book, version]);

  async function change(t: Transaction, value: string) {
    const categoryId = value === '' ? null : Number(value);
    try {
      await api.setCategory(t.id, categoryId, saveRule);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!rows) return <p className="muted">불러오는 중…</p>;

  const shown = onlyUncategorized ? rows.filter((r) => r.categoryId === null) : rows;
  const uncategorized = rows.filter((r) => r.categoryId === null).length;

  return (
    <section>
      <div className="filters">
        <label>
          <input type="checkbox" checked={onlyUncategorized} onChange={(e) => setOnlyUncategorized(e.target.checked)} />
          미분류만 ({uncategorized})
        </label>
        <label>
          <input type="checkbox" checked={saveRule} onChange={(e) => setSaveRule(e.target.checked)} />
          같은 가맹점도 이 분류로
        </label>
      </div>

      {shown.length === 0 && <p className="muted">표시할 거래가 없습니다.</p>}
      <ul className="tx-list">
        {shown.map((t) => (
          <li key={t.id} className={t.isCancel ? 'cancel' : ''}>
            <div className="tx-main">
              <span className="merchant">{t.merchantRaw}</span>
              <span className={`num ${t.amount > 0 ? 'plus' : ''}`}>{won(t.amount)}</span>
            </div>
            <div className="tx-sub">
              <span className="muted small">
                {new Date(t.occurredAt).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' })} ·{' '}
                {t.accountName}
                {t.isCancel && ' · 취소'}
                {t.installmentMonths ? ` · ${t.installmentMonths}개월 할부` : ''}
              </span>
              <select value={t.categoryId ?? ''} onChange={(e) => change(t, e.target.value)} className={t.categoryId === null ? 'uncat' : ''}>
                <option value="">미분류</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
