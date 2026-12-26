import { FormEvent, useState } from 'react';
import { Account, AccountKind, api, ApiError, ImportSummary, won } from '../api';

const KIND_LABEL: Record<AccountKind, string> = { credit_card: '신용카드', check_card: '체크카드', bank: '통장', other: '페이·기타' };

export function UploadView({ accounts, onChanged }: { accounts: Account[]; onChanged: () => void }) {
  const [accountId, setAccountId] = useState<number | ''>('');
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.upload(accountId === '' ? null : accountId, file, password));
      setPassword('');
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <form className="card" onSubmit={submit}>
        <h2>명세서 올리기</h2>
        <label>
          결제수단
          <select value={accountId} onChange={(e) => setAccountId(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">자동 (뱅크샐러드 내보내기)</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({KIND_LABEL[a.kind]})
              </option>
            ))}
          </select>
        </label>
        <label>
          파일 (zip · xlsx · xls · csv)
          <input type="file" accept=".zip,.xlsx,.xls,.csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </label>
        <label>
          파일 비밀번호 (걸려 있을 때만)
          <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" disabled={busy || !file}>
          {busy ? '올리는 중…' : '올리기'}
        </button>
        <p className="muted small">파일과 비밀번호는 서버 메모리에서만 쓰고 저장하지 않습니다.</p>
      </form>

      {result && (
        <div className="card ok">
          <h2>들어갔습니다</h2>
          <p>
            {result.periodStart} ~ {result.periodEnd} · {result.rowCount}건 중 새로 {result.insertedCount}건
            {result.duplicateCount > 0 && `, 중복 ${result.duplicateCount}건 건너뜀`}
          </p>
          <p>파싱 합계 {won(result.parsedTotal)}</p>
          {result.missingCount > 0 && <p>새 파일에서 사라진 {result.missingCount}건은 합계에서 뺐습니다.</p>}
          {result.monthlyChecks && <MonthlyChecks checks={result.monthlyChecks} />}
          {result.totalMatches === true && <p className="good">명세서 합계와 맞습니다 ✓</p>}
          {result.totalMatches === false && (
            <p className="error">명세서 합계 {won(result.statementTotal ?? 0)} 와 다릅니다 — 파서를 확인해야 합니다.</p>
          )}
        </div>
      )}

      {error && (
        <div className="card">
          <p className="error">{error.message}</p>
          {error.preview && (
            <>
              <p className="muted small">파일 앞부분 (이 양식의 파서를 만들 때 씁니다)</p>
              <div className="preview">
                <table>
                  <tbody>
                    {error.preview.map((r, i) => (
                      <tr key={i}>
                        {r.map((c, j) => (
                          <td key={j}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <AccountBooks accounts={accounts} onChanged={onChanged} />
      <AccountForm onCreated={onChanged} />
    </section>
  );
}

function MonthlyChecks({ checks }: { checks: NonNullable<ImportSummary['monthlyChecks']> }) {
  const bad = checks.filter((c) => c.mismatched.length > 0);
  if (bad.length === 0) return <p className="good">{checks.length}개월 분류별 합계가 모두 맞습니다 ✓</p>;
  return (
    <p className="error">
      합계가 다른 달: {bad.map((c) => `${c.month} (${c.mismatched.join(', ')})`).join(' · ')}
    </p>
  );
}

function AccountBooks({ accounts, onChanged }: { accounts: Account[]; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const books = [...new Set(['개인', ...accounts.map((a) => a.book)])];
  if (accounts.length === 0 || books.length < 2) return null;

  async function change(id: number, book: string) {
    try {
      setError(null);
      await api.setBook(id, book);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <details className="card">
      <summary>결제수단별 장부</summary>
      {accounts.map((a) => (
        <label key={a.id}>
          {a.name}
          <select value={a.book} onChange={(e) => change(a.id, e.target.value)}>
            {books.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <p className="error">{error}</p>}
    </details>
  );
}

function AccountForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [kind, setKind] = useState<AccountKind>('credit_card');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api.createAccount({ name, institution, kind });
      setName('');
      setInstitution('');
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>결제수단 추가</h2>
      <label>
        이름
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 현대카드 M" required />
      </label>
      <label>
        기관
        <input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="예: 현대카드" required />
      </label>
      <label>
        종류
        <select value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
          {Object.entries(KIND_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <button type="submit">추가</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
