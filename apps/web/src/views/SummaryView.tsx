import { useEffect, useState } from 'react';
import { api, MonthlyReport, won } from '../api';

export function SummaryView({ month, book, version }: { month: string; book: string; version: number }) {
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.report(month, book).then(setReport).catch((e: Error) => setError(e.message));
  }, [month, book, version]);

  if (error) return <p className="error">{error}</p>;
  if (!report) return <p className="muted">불러오는 중…</p>;

  const spending = report.byCategory.filter((c) => c.kind === 'expense');
  const max = Math.max(1, ...spending.map((c) => -c.total));
  const transfers = report.byCategory.filter((c) => c.kind === 'transfer');

  return (
    <section>
      <div className="stats">
        <div className="stat">
          <span className="label">쓴 돈</span>
          <strong>{won(-report.expense)}</strong>
        </div>
        <div className="stat">
          <span className="label">들어온 돈</span>
          <strong>{won(report.income)}</strong>
        </div>
      </div>

      {spending.length === 0 ? (
        <p className="muted">이 달의 지출이 없습니다. «올리기»에서 명세서를 넣어 보세요.</p>
      ) : (
        <ul className="bars">
          {spending.map((c) => (
            <li key={c.categoryId ?? 'none'}>
              <div className="bar-head">
                <span className={c.categoryId === null ? 'uncat' : ''}>{c.name}</span>
                <span className="num">{won(-c.total)}</span>
              </div>
              <div className="bar">
                <div style={{ width: `${(Math.max(0, -c.total) / max) * 100}%` }} />
              </div>
              <span className="muted small">{c.count}건</span>
            </li>
          ))}
        </ul>
      )}

      {transfers.length > 0 && (
        <p className="muted small">
          합계에서 뺀 이체: {transfers.map((t) => `${t.name} ${won(Math.abs(t.total))}`).join(' · ')}
        </p>
      )}
    </section>
  );
}
