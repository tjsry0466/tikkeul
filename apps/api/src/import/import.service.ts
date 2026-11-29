import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db';
import { accounts, categoryRules, importBatches, transactions } from '../db/schema';
import { matchCategory } from '../ledger/category-matcher';
import { kstDate } from '../ledger/kst';
import { dedupeKeys } from './dedupe';
import { loadTables, PasswordRequiredError, RawTable, WrongPasswordError } from './loader/file-loader';
import { STATEMENT_PARSERS, StatementParser } from './parsers/statement-parser';

export interface ImportInput {
  accountId: number;
  fileName: string;
  buffer: Buffer;
  password?: string;
}

export interface ImportSummary {
  batchId: number;
  parserKey: string;
  rowCount: number;
  insertedCount: number;
  duplicateCount: number;
  parsedTotal: number;
  statementTotal: number | null;
  /** 파일 합계가 있을 때만 판정한다. */
  totalMatches: boolean | null;
  periodStart: string | null;
  periodEnd: string | null;
}

export class UnsupportedFormatError extends BadRequestException {
  constructor(preview: string[][]) {
    super({ message: '지원하지 않는 양식입니다. 이 양식의 파서를 추가해야 합니다.', preview });
  }
}

/**
 * 파일 1개 → 거래 저장까지의 순서.
 * ① 형식 풀기(loader) → ② 양식 판정(parser.canParse) → ③ 공통 형식으로 변환(parser.parse)
 * → ④ 중복 키 → ⑤ 분류 규칙 → ⑥ 저장 → ⑦ 합계 대조.
 */
@Injectable()
export class ImportService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STATEMENT_PARSERS) private readonly parsers: StatementParser[],
  ) {}

  async importFile(input: ImportInput): Promise<ImportSummary> {
    const [account] = await this.db.select().from(accounts).where(eq(accounts.id, input.accountId));
    if (!account) throw new NotFoundException('결제수단이 없습니다.');

    const fileSha256 = createHash('sha256').update(input.buffer).digest('hex');
    const [dup] = await this.db
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(and(eq(importBatches.accountId, account.id), eq(importBatches.fileSha256, fileSha256)));
    if (dup) throw new ConflictException('이미 넣은 파일입니다.');

    let tables: RawTable[];
    try {
      tables = await loadTables(input.buffer, input.fileName, input.password);
    } catch (e) {
      if (e instanceof PasswordRequiredError || e instanceof WrongPasswordError) throw new BadRequestException(e.message);
      throw e;
    }

    const candidates = this.parsers.filter((p) => p.accountKinds.includes(account.kind));
    let picked: { parser: StatementParser; table: RawTable } | undefined;
    for (const table of tables) {
      const parser = candidates.find((p) => p.canParse(table));
      if (parser) {
        picked = { parser, table };
        break;
      }
    }
    if (!picked) throw new UnsupportedFormatError(previewOf(tables));

    const result = picked.parser.parse(picked.table);
    const txs = result.transactions;
    const keys = dedupeKeys(account.id, txs);
    const rules = await this.db.select().from(categoryRules);
    const parsedTotal = txs.reduce((s, t) => s + t.amount, 0);
    const dates = txs.map((t) => kstDate(t.occurredAt)).sort();

    return this.db.transaction(async (tx) => {
      const [batch] = await tx
        .insert(importBatches)
        .values({
          accountId: account.id,
          parserKey: picked.parser.key,
          fileName: input.fileName,
          fileSha256,
          rowCount: txs.length,
          insertedCount: 0,
          parsedTotal,
          statementTotal: result.statementTotal ?? null,
          periodStart: dates[0] ?? null,
          periodEnd: dates.at(-1) ?? null,
        })
        .returning();

      const inserted = txs.length
        ? await tx
            .insert(transactions)
            .values(
              txs.map((t, i) => {
                const categoryId = matchCategory(t.merchantRaw, rules);
                return {
                  accountId: account.id,
                  importBatchId: batch.id,
                  sourceRow: t.sourceRow,
                  occurredAt: t.occurredAt,
                  amount: t.amount,
                  merchantRaw: t.merchantRaw,
                  memo: t.memo ?? null,
                  approvalNo: t.approvalNo ?? null,
                  installmentMonths: t.installmentMonths ?? null,
                  isCancel: t.isCancel,
                  categoryId,
                  categorySource: categoryId ? ('rule' as const) : null,
                  dedupeKey: keys[i],
                };
              }),
            )
            .onConflictDoNothing({ target: transactions.dedupeKey })
            .returning({ id: transactions.id })
        : [];

      await tx.update(importBatches).set({ insertedCount: inserted.length }).where(eq(importBatches.id, batch.id));

      const statementTotal = result.statementTotal ?? null;
      return {
        batchId: batch.id,
        parserKey: picked.parser.key,
        rowCount: txs.length,
        insertedCount: inserted.length,
        duplicateCount: txs.length - inserted.length,
        parsedTotal,
        statementTotal,
        totalMatches: statementTotal === null ? null : statementTotal === parsedTotal,
        periodStart: dates[0] ?? null,
        periodEnd: dates.at(-1) ?? null,
      };
    });
  }
}

/** 파서를 새로 만들 때 볼 수 있게 표 앞부분만 돌려준다(로그에는 남기지 않는다). */
function previewOf(tables: RawTable[]): string[][] {
  return (tables[0]?.rows ?? []).slice(0, 12).map((r) => r.slice(0, 12).map((c) => c.slice(0, 30)));
}
