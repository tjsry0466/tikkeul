import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTables, PasswordRequiredError, WrongPasswordError } from '../src/import/loader/file-loader';

const fx = (name: string): Buffer => readFileSync(join(__dirname, 'fixtures', name));

describe('loadTables', () => {
  it('일반 xlsx', async () => {
    const [t] = await loadTables(fx('sample-card.xlsx'), 'sample-card.xlsx');
    expect(t.rows[2]).toEqual(['이용일자', '이용가맹점', '이용금액', '승인번호']);
    expect(t.rows[3]).toEqual(['2026.11.03 08:10', '스타벅스 광화문', '4,500', 'A001']);
  });

  it('암호 xlsx 는 비밀번호로 풀면 일반 xlsx 와 같은 표', async () => {
    const plain = await loadTables(fx('sample-card.xlsx'), 'a.xlsx');
    const dec = await loadTables(fx('sample-card-encrypted.xlsx'), 'a.xlsx', '900101');
    expect(dec[0].rows).toEqual(plain[0].rows);
  });

  it('암호 xlsx 에 비밀번호가 없거나 틀리면 구분되는 오류', async () => {
    await expect(loadTables(fx('sample-card-encrypted.xlsx'), 'a.xlsx')).rejects.toBeInstanceOf(PasswordRequiredError);
    await expect(loadTables(fx('sample-card-encrypted.xlsx'), 'a.xlsx', 'nope')).rejects.toBeInstanceOf(WrongPasswordError);
  });

  it('확장자만 .xls 인 HTML 표', async () => {
    const [t] = await loadTables(fx('sample-card-html.xls'), 'sample-card-html.xls');
    expect(t.rows[0]).toEqual(['이용일자', '이용가맹점', '이용금액', '승인번호']);
    expect(t.rows[1][1]).toBe('스타벅스 광화문');
  });

  it('EUC-KR csv', async () => {
    const [t] = await loadTables(fx('sample-bank.csv'), 'sample-bank.csv');
    expect(t.rows[0]).toEqual(['거래일시', '적요', '출금액', '입금액', '잔액']);
    expect(t.rows[1][1]).toBe('카드대금');
  });
});
