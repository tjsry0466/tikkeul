import type { RawTable } from '../src/import/loader/file-loader';
import type { AccountKind, ParseResult, ParsedTransaction, StatementParser } from '../src/import/parsers/statement-parser';
import { columnIndex, findHeaderRow, parseKrw, parseKstDateTime } from '../src/import/parsers/table-utils';

/** 테스트 전용 합성 카드 양식 파서. 실제 기관 파서가 따를 모양의 예시이기도 하다. */
export class SampleCardParser implements StatementParser {
  readonly key = 'sample-card-v1';
  readonly label = '[TEST] 합성 카드';
  readonly accountKinds: readonly AccountKind[] = ['credit_card', 'check_card'];
  private readonly required = ['이용일자', '이용가맹점', '이용금액'] as const;

  canParse(table: RawTable): boolean {
    return findHeaderRow(table.rows, this.required) >= 0;
  }

  parse(table: RawTable): ParseResult {
    const h = findHeaderRow(table.rows, this.required);
    const header = table.rows[h];
    const [iDate, iMerchant, iAmount, iApproval] = ['이용일자', '이용가맹점', '이용금액', '승인번호'].map((n) => columnIndex(header, n));
    const transactions: ParsedTransaction[] = [];
    let statementTotal: number | undefined;
    for (let r = h + 1; r < table.rows.length; r++) {
      const row = table.rows[r];
      if (row[iDate] === '합계') {
        const t = parseKrw(row[iAmount] ?? '');
        if (t !== null) statementTotal = -t;
        continue;
      }
      const occurredAt = parseKstDateTime(row[iDate] ?? '');
      const amountInFile = parseKrw(row[iAmount] ?? '');
      if (!occurredAt || amountInFile === null) continue;
      transactions.push({
        occurredAt,
        amount: -amountInFile, // 카드 파일의 양수 = 쓴 돈 → 음수로
        merchantRaw: row[iMerchant],
        approvalNo: iApproval >= 0 ? row[iApproval] || undefined : undefined,
        isCancel: amountInFile < 0,
        sourceRow: r,
      });
    }
    return { transactions, statementTotal };
  }
}
