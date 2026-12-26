import { useCallback, useEffect, useState } from 'react';
import { Account, api, Category, currentMonth, shiftMonth } from './api';
import { SummaryView } from './views/SummaryView';
import { TransactionsView } from './views/TransactionsView';
import { UploadView } from './views/UploadView';

type Tab = 'summary' | 'transactions' | 'upload';

const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: '요약' },
  { id: 'transactions', label: '내역' },
  { id: 'upload', label: '올리기' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('summary');
  const [month, setMonth] = useState(currentMonth());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [book, setBook] = useState('개인');
  const [error, setError] = useState<string | null>(null);
  // 올리기·분류 변경 뒤 요약·내역을 다시 읽게 하는 신호
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    Promise.all([api.accounts(), api.categories()])
      .then(([a, c]) => {
        setAccounts(a);
        setCategories(c);
      })
      .catch((e: Error) => setError(e.message));
  }, [version]);

  const books = [...new Set(['개인', ...accounts.map((a) => a.book)])];

  return (
    <div className="app">
      <header className="top">
        <h1>티끌</h1>
        {tab !== 'upload' && (
          <div className="month">
            <button aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <span>{month.replace('-', '. ')}</span>
            <button aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          </div>
        )}
      </header>

      {tab !== 'upload' && books.length > 1 && (
        <div className="books" role="group" aria-label="장부">
          {books.map((b) => (
            <button key={b} aria-pressed={b === book} className={b === book ? 'on' : ''} onClick={() => setBook(b)}>
              {b}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <main>
        {tab === 'summary' && <SummaryView month={month} book={book} version={version} />}
        {tab === 'transactions' && (
          <TransactionsView month={month} book={book} version={version} categories={categories} onChanged={bump} />
        )}
        {tab === 'upload' && <UploadView accounts={accounts} onChanged={bump} />}
      </main>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
