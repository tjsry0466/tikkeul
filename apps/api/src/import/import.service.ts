import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { DB, Db } from '../db/db';
import { accounts, categories, categoryRules, importBatches, transactions } from '../db/schema';
import { matchCategory } from '../ledger/category-matcher';
import { kstDate } from '../ledger/kst';
import { sourceCategoryName } from '../ledger/source-category';
import { dedupeKeys } from './dedupe';
import { loadTables, PasswordRequiredError, RawTable, WrongPasswordError } from './loader/file-loader';
import { MonthlyCheck, ParsedTransaction, STATEMENT_PARSERS, StatementParser } from './parsers/statement-parser';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type NewTransaction = typeof transactions.$inferInsert;

/** 한 INSERT 의 바인드 변수 상한(65,534)을 넘지 않게 나눠 넣는다. */
const INSERT_CHUNK = 1000;

export interface ImportInput {
  /** 결제수단이 섞인 파일이면 비운다. */
  accountId?: number;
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
  /** 파일에 월별 합계가 있을 때만. */
  monthlyChecks: MonthlyCheck[] | null;
  /** 같은 기간 새 파일에서 사라져 이번에 합계에서 뺀 거래 수. */
  missingCount: number;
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
    let tables: RawTable[];
    try {
      tables = await loadTables(input.buffer, input.fileName, input.password);
    } catch (e) {
      if (e instanceof PasswordRequiredError || e instanceof WrongPasswordError) throw new BadRequestException(e.message);
      throw e;
    }

    // 결제수단이 섞인 양식은 무엇을 골랐든 파일 안의 결제수단을 따른다.
    let picked = this.pick(tables, this.parsers.filter((p) => p.multiAccount));
    let accountId: number | null = null;
    if (!picked) {
      if (input.accountId === undefined) {
        throw this.pick(tables, this.parsers) ? new BadRequestException('결제수단을 골라 주세요.') : new UnsupportedFormatError(previewOf(tables));
      }
      const [account] = await this.db.select().from(accounts).where(eq(accounts.id, input.accountId));
      if (!account) throw new NotFoundException('결제수단이 없습니다.');
      accountId = account.id;
      picked = this.pick(tables, this.parsers.filter((p) => p.accountKinds.includes(account.kind)));
    }

    const fileSha256 = createHash('sha256').update(input.buffer).digest('hex');
    const [dup] = await this.db
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(
        and(accountId === null ? isNull(importBatches.accountId) : eq(importBatches.accountId, accountId), eq(importBatches.fileSha256, fileSha256)),
      );
    if (dup) throw new ConflictException('이미 넣은 파일입니다.');
    if (!picked) throw new UnsupportedFormatError(previewOf(tables));

    const { parser } = picked;
    const result = parser.parse(picked.table, tables);
    const txs = result.transactions;
    const parsedTotal = txs.reduce((s, t) => s + t.amount, 0);
    const statementTotal = result.statementTotal ?? null;
    const dates = txs.map((t) => kstDate(t.occurredAt)).sort();
    const period = { periodStart: dates[0] ?? null, periodEnd: dates.at(-1) ?? null };

    return this.db.transaction(async (tx) => {
      const rules = await tx.select().from(categoryRules);
      const idByName = new Map((await tx.select().from(categories)).map((c) => [c.name, c.id]));
      const accountIds = accountId === null ? await this.resolveAccounts(tx, txs, parser) : null;

      const [batch] = await tx
        .insert(importBatches)
        .values({
          accountId,
          parserKey: parser.key,
          fileName: input.fileName,
          fileSha256,
          rowCount: txs.length,
          insertedCount: 0,
          parsedTotal,
          statementTotal,
          ...period,
        })
        .returning();

      // 중복 키의 «몇 번째»는 결제수단마다 따로 매긴다.
      const byAccount = new Map<number, ParsedTransaction[]>();
      for (const t of txs) {
        const id = accountId ?? accountIds!.get(t.accountName!)!;
        byAccount.set(id, [...(byAccount.get(id) ?? []), t]);
      }
      const values: NewTransaction[] = [...byAccount].flatMap(([id, list]) => {
        const keys = dedupeKeys(id, list);
        return list.map((t, i): NewTransaction => {
          const byRule = matchCategory(t.merchantRaw, rules);
          const categoryId = byRule ?? idByName.get(sourceCategoryName(t.sourceCategory) ?? '') ?? null;
          return {
            accountId: id,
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
            categorySource: byRule ? 'rule' : categoryId ? 'source' : null,
            sourceCategory: t.sourceCategory ?? null,
            dedupeKey: keys[i],
          };
        });
      });

      let insertedCount = 0;
      for (let i = 0; i < values.length; i += INSERT_CHUNK) {
        const rows = await tx
          .insert(transactions)
          .values(values.slice(i, i + INSERT_CHUNK))
          .onConflictDoNothing({ target: transactions.dedupeKey })
          .returning({ id: transactions.id });
        insertedCount += rows.length;
      }
      const missingCount = parser.multiAccount ? await this.markMissing(tx, parser.key, batch.id, period, values) : 0;
      await tx.update(importBatches).set({ insertedCount }).where(eq(importBatches.id, batch.id));

      return {
        batchId: batch.id,
        parserKey: parser.key,
        rowCount: txs.length,
        insertedCount,
        duplicateCount: txs.length - insertedCount,
        parsedTotal,
        statementTotal,
        totalMatches: statementTotal === null ? null : statementTotal === parsedTotal,
        monthlyChecks: result.monthlyChecks ?? null,
        missingCount,
        ...period,
      };
    });
  }

  private pick(tables: RawTable[], parsers: StatementParser[]): { parser: StatementParser; table: RawTable } | undefined {
    for (const table of tables) {
      const parser = parsers.find((p) => p.canParse(table));
      if (parser) return { parser, table };
    }
    return undefined;
  }

  /** 파일에 나온 결제수단 이름 → 계좌 id. 없는 것은 만든다. */
  private async resolveAccounts(tx: Tx, txs: ParsedTransaction[], parser: StatementParser): Promise<Map<string, number>> {
    const institution = parser.key;
    const existing = await tx.select().from(accounts).where(eq(accounts.institution, institution));
    const ids = new Map(existing.map((a) => [a.name, a.id]));
    const missing = [...new Set(txs.map((t) => t.accountName!))].filter((name) => !ids.has(name));
    if (missing.length > 0) {
      const created = await tx
        .insert(accounts)
        .values(missing.map((name) => ({ name, institution, kind: guessKind(name) })))
        .returning();
      for (const a of created) ids.set(a.name, a.id);
    }
    return ids;
  }

  /**
   * 새 파일이 덮는 기간에 있던 거래가 새 파일엔 없으면(취소·수정) 합계에서 뺀다. 다시 나타나면 되살린다.
   * 잘못 지우지 않게 세 경우는 건드리지 않는다:
   * - 첫날(내보낸 시각에 따라 하루가 잘릴 수 있다)
   * - 더 최근까지 담은 파일을 이미 넣은 뒤 옛 파일을 올린 경우
   * - 결제수단이 통째로 빠진 경우(연결 해제로 본다)
   */
  private async markMissing(
    tx: Tx,
    parserKey: string,
    batchId: number,
    period: { periodStart: string | null; periodEnd: string | null },
    values: NewTransaction[],
  ): Promise<number> {
    if (!period.periodStart || !period.periodEnd) return 0;
    const [latest] = await tx
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(eq(importBatches.parserKey, parserKey))
      .orderBy(desc(importBatches.periodEnd), desc(importBatches.id))
      .limit(1);
    if (latest.id !== batchId) return 0;

    const DAY = 24 * 3600_000;
    const from = new Date(Date.parse(`${period.periodStart}T00:00:00+09:00`) + DAY);
    const to = new Date(Date.parse(`${period.periodEnd}T00:00:00+09:00`) + DAY);
    const keys = new Set(values.map((v) => v.dedupeKey));
    const inRange = await tx
      .select({ id: transactions.id, dedupeKey: transactions.dedupeKey, missingSince: transactions.missingSince })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, [...new Set(values.map((v) => v.accountId))]),
          gte(transactions.occurredAt, from),
          lt(transactions.occurredAt, to),
        ),
      );
    const gone = inRange.filter((t) => !t.missingSince && !keys.has(t.dedupeKey)).map((t) => t.id);
    const back = inRange.filter((t) => t.missingSince && keys.has(t.dedupeKey)).map((t) => t.id);
    if (gone.length > 0) await tx.update(transactions).set({ missingSince: new Date() }).where(inArray(transactions.id, gone));
    if (back.length > 0) await tx.update(transactions).set({ missingSince: null }).where(inArray(transactions.id, back));
    return gone.length;
  }
}

function guessKind(name: string): 'credit_card' | 'check_card' | 'bank' | 'other' {
  if (name.includes('체크')) return 'check_card';
  if (/통장|예금|예탁금|계좌/.test(name)) return 'bank';
  if (name.includes('카드')) return 'credit_card';
  return 'other';
}

/** 파서를 새로 만들 때 볼 수 있게 표 앞부분만 돌려준다(로그에는 남기지 않는다). */
function previewOf(tables: RawTable[]): string[][] {
  return (tables[0]?.rows ?? []).slice(0, 12).map((r) => r.slice(0, 12).map((c) => c.slice(0, 30)));
}
