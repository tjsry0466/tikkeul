import type { RawTable } from '../loader/file-loader';
import type { AccountKind, MonthlyCheck, ParseResult, ParsedTransaction, StatementParser } from './statement-parser';
import { columnIndex, findHeaderRow, parseKrw, parseKstDateTime } from './table-utils';

const COLUMNS = ['날짜', '시간', '타입', '대분류', '내용', '금액', '화폐', '결제수단'] as const;

/**
 * 뱅크샐러드 «데이터 내보내기» 엑셀. 결제수단 전부가 한 표에 있다.
 * 금액 부호는 파일 그대로다(나간 돈 음수). 양식은 2026-12-14·12-27 파일로 확인했다.
 */
export class BanksaladParser implements StatementParser {
  readonly key = 'banksalad-v1';
  readonly label = '뱅크샐러드 내보내기';
  readonly accountKinds: readonly AccountKind[] = [];
  readonly multiAccount = true;

  canParse(table: RawTable): boolean {
    return findHeaderRow(table.rows, COLUMNS) >= 0;
  }

  parse(table: RawTable, allTables: readonly RawTable[] = []): ParseResult {
    const h = findHeaderRow(table.rows, COLUMNS);
    const [iDate, iTime, iType, iMajor, iMerchant, iAmount, iCurrency, iAccount] = COLUMNS.map((n) =>
      columnIndex(table.rows[h], n),
    );
    const transactions: ParsedTransaction[] = [];
    const sums = new Map<string, number>();
    for (let r = h + 1; r < table.rows.length; r++) {
      const row = table.rows[r];
      if (row.every((c) => c === '')) continue;
      const occurredAt = parseKstDateTime(`${row[iDate]} ${row[iTime]}`.trim());
      const amount = parseKrw(row[iAmount] ?? '');
      // 읽지 못한 행을 조용히 건너뛰면 지출이 빠진 채 «성공»으로 보인다.
      if (!occurredAt || amount === null || !row[iAccount]) throw new Error(`뱅크샐러드 ${r + 1}행을 읽지 못했습니다.`);
      if (row[iCurrency] !== 'KRW') throw new Error(`뱅크샐러드 ${r + 1}행: 원화가 아닌 거래는 아직 지원하지 않습니다.`);
      const type = row[iType];
      const major = row[iMajor];
      transactions.push({
        occurredAt,
        amount,
        merchantRaw: row[iMerchant],
        accountName: row[iAccount],
        sourceCategory: `${type}/${major}`,
        isCancel: type === '지출' && amount > 0,
        sourceRow: r,
      });
      const k = `${type}|${row[iDate].slice(0, 7)}|${major}`;
      sums.set(k, (sums.get(k) ?? 0) + amount);
    }
    return { transactions, monthlyChecks: checkMonths(allTables, sums) };
  }
}

/**
 * «뱅샐현황» 시트의 현금흐름 표(분류 × 월)와 거래 합을 맞대어 본다.
 * 환불이 더 큰 달은 시트가 부호를 지우고 적어서 절댓값으로 비교한다.
 */
function checkMonths(tables: readonly RawTable[], sums: ReadonlyMap<string, number>): MonthlyCheck[] | undefined {
  for (const { rows } of tables) {
    const h = rows.findIndex((r) => r.includes('월평균') && r.includes('총계'));
    if (h < 0) continue;
    const months = rows[h].flatMap((c, i) => (/^\d{4}-\d{2}$/.test(c) ? [{ month: c, col: i }] : []));
    const iName = rows[h].indexOf('항목');
    const checks = new Map<string, MonthlyCheck>(months.map(({ month }) => [month, { month, checked: 0, mismatched: [] }]));
    const seen = new Set<string>();
    let type = '수입';
    for (let r = h + 1; r < rows.length; r++) {
      const name = rows[r][iName];
      if (name === '월수입 총계') {
        type = '지출';
        continue;
      }
      if (name === '월지출 총계') break;
      if (!name) continue;
      for (const { month, col } of months) {
        const k = `${type}|${month}|${name}`;
        seen.add(k);
        const check = checks.get(month)!;
        check.checked++;
        if (Math.abs(parseKrw(rows[r][col]) ?? 0) !== Math.abs(sums.get(k) ?? 0)) check.mismatched.push(`${type}/${name}`);
      }
    }
    // 거래엔 있는데 시트엔 없는 분류도 어긋난 것이다.
    for (const [k, v] of sums) {
      const [t, month, name] = k.split('|');
      if (t !== '이체' && v !== 0 && !seen.has(k)) checks.get(month)?.mismatched.push(`${t}/${name}`);
    }
    return [...checks.values()];
  }
  return undefined;
}
