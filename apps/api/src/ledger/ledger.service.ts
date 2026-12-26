import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db';
import { accounts, categories, categoryRules, transactions } from '../db/schema';
import { matchCategory } from './category-matcher';
import { sourceCategoryName } from './source-category';
import { kstMonthRange } from './kst';

type NewAccount = typeof accounts.$inferInsert;
type NewRule = typeof categoryRules.$inferInsert;

export interface CategoryTotal {
  categoryId: number | null;
  name: string;
  kind: 'expense' | 'income' | 'transfer' | null;
  total: number;
  count: number;
}

export interface MonthlyReport {
  month: string;
  expense: number;
  income: number;
  byCategory: CategoryTotal[];
}

/**
 * 다른 장부 계좌에 같은 금액·반대 방향 이체가 10분 안에 있으면 그 장부 이름.
 * 장부 사이로 옮긴 돈을 양쪽 수입으로 두 번 잡지 않으려고 쓴다.
 */
const COUNTER_BOOK = sql<string | null>`(
  select a2.book from transactions t2 join accounts a2 on a2.id = t2.account_id
  where t2.amount = -${transactions.amount} and t2.amount <> 0 and a2.book <> ${accounts.book} and t2.missing_since is null
    and t2.occurred_at between ${transactions.occurredAt} - interval '10 minutes' and ${transactions.occurredAt} + interval '10 minutes'
    and t2.source_category like '이체/%' and ${transactions.sourceCategory} like '이체/%'
  limit 1)`;

/** 화면에서 «같은 가맹점도»로 만든 규칙. 넓은 규칙(10 이하)보다 먼저, 금액까지 정한 규칙(100)보다 나중. */
const MERCHANT_RULE_PRIORITY = 50;

@Injectable()
export class LedgerService {
  constructor(@Inject(DB) private readonly db: Db) {}

  listAccounts() {
    return this.db.select().from(accounts).orderBy(asc(accounts.id));
  }

  async createAccount(input: NewAccount) {
    if (!input.name?.trim() || !input.institution?.trim()) throw new BadRequestException('name·institution 이 필요합니다.');
    const [row] = await this.db.insert(accounts).values(input).returning();
    return row;
  }

  /** 계좌를 다른 장부로 옮긴다. 장부를 따지는 규칙이 있으니 분류도 다시 매긴다. */
  async setBook(id: number, book: string) {
    if (!book?.trim()) throw new BadRequestException('book 이 필요합니다.');
    const [row] = await this.db.update(accounts).set({ book: book.trim() }).where(eq(accounts.id, id)).returning();
    if (!row) throw new NotFoundException('결제수단이 없습니다.');
    await this.reapplyRules();
    return row;
  }

  listCategories() {
    return this.db.select().from(categories).orderBy(asc(categories.id));
  }

  listRules() {
    return this.db.select().from(categoryRules).orderBy(desc(categoryRules.priority), asc(categoryRules.id));
  }

  /** 규칙을 만들고, 손으로 고치지 않은 기존 거래에 바로 다시 적용한다. */
  async createRule(input: NewRule) {
    if (!input.pattern?.trim()) throw new BadRequestException('pattern 이 필요합니다.');
    const [row] = await this.db.insert(categoryRules).values(input).returning();
    const updated = await this.reapplyRules();
    return { rule: row, updated };
  }

  async deleteRule(id: number) {
    await this.db.delete(categoryRules).where(eq(categoryRules.id, id));
    await this.reapplyRules();
  }

  /** manual 이 아닌 거래 전부에 규칙을 다시 적용한다. 맞는 규칙이 없으면 원본 서비스의 분류로 돌아간다. 바뀐 건수를 돌려준다. */
  async reapplyRules(): Promise<number> {
    const rules = await this.listRules();
    const rows = await this.db
      .select({
        id: transactions.id,
        merchant: transactions.merchantRaw,
        amount: transactions.amount,
        book: accounts.book,
        sourceCategory: transactions.sourceCategory,
        counterBook: COUNTER_BOOK,
        categoryId: transactions.categoryId,
        categorySource: transactions.categorySource,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(or(isNull(transactions.categorySource), ne(transactions.categorySource, 'manual')));
    const idByName = new Map((await this.listCategories()).map((c) => [c.name, c.id]));
    // 바뀔 값이 같은 거래끼리 묶어 한 번에 고친다.
    const changes = new Map<string, { categoryId: number | null; categorySource: 'rule' | 'source' | null; ids: number[] }>();
    for (const r of rows) {
      const byRule = matchCategory(r, rules);
      const categoryId = byRule ?? idByName.get(sourceCategoryName(r.sourceCategory) ?? '') ?? null;
      const categorySource = byRule ? 'rule' : categoryId ? 'source' : null;
      if (categoryId === r.categoryId && categorySource === r.categorySource) continue;
      const key = `${categoryId}|${categorySource}`;
      const change = changes.get(key) ?? { categoryId, categorySource, ids: [] };
      change.ids.push(r.id);
      changes.set(key, change);
    }
    let updated = 0;
    await this.db.transaction(async (tx) => {
      for (const { ids, ...value } of changes.values()) {
        await tx.update(transactions).set(value).where(inArray(transactions.id, ids));
        updated += ids.length;
      }
    });
    return updated;
  }

  listTransactions(month: string, book?: string) {
    const { start, end } = kstMonthRange(month);
    return this.db
      .select({
        id: transactions.id,
        occurredAt: transactions.occurredAt,
        amount: transactions.amount,
        merchantRaw: transactions.merchantRaw,
        memo: transactions.memo,
        isCancel: transactions.isCancel,
        installmentMonths: transactions.installmentMonths,
        accountId: transactions.accountId,
        accountName: accounts.name,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        categorySource: transactions.categorySource,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end), isNull(transactions.missingSince), book ? eq(accounts.book, book) : undefined))
      .orderBy(desc(transactions.occurredAt), desc(transactions.id));
  }

  /** 거래 분류를 손으로 정한다. saveRule 이면 같은 가맹점 규칙도 만든다. */
  async setCategory(id: number, categoryId: number | null, saveRule: boolean) {
    const [row] = await this.db
      .update(transactions)
      .set({ categoryId, categorySource: categoryId ? 'manual' : null })
      .where(eq(transactions.id, id))
      .returning();
    if (!row) throw new NotFoundException('거래가 없습니다.');
    if (saveRule && categoryId) await this.upsertMerchantRule(row.merchantRaw, categoryId);
    return row;
  }

  /**
   * 같은 가맹점 규칙이 이미 있으면 분류만 바꾼다. 새로 하나 더 만들면 오래된 규칙이 먼저 맞아
   * 사용자가 고친 분류가 다른 거래·다음 가져오기에 반영되지 않는다.
   */
  private async upsertMerchantRule(pattern: string, categoryId: number) {
    const [existing] = await this.db
      .select({ id: categoryRules.id })
      .from(categoryRules)
      .where(
        and(
          eq(categoryRules.pattern, pattern),
          eq(categoryRules.matchType, 'contains'),
          isNull(categoryRules.direction),
          isNull(categoryRules.minAmount),
          isNull(categoryRules.maxAmount),
          isNull(categoryRules.book),
          isNull(categoryRules.sourcePrefix),
          isNull(categoryRules.counterBook),
        ),
      );
    if (!existing) return this.createRule({ pattern, matchType: 'contains', categoryId, priority: MERCHANT_RULE_PRIORITY });
    await this.db.update(categoryRules).set({ categoryId }).where(eq(categoryRules.id, existing.id));
    await this.reapplyRules();
  }

  /**
   * 월 합계. transfer(카드대금·내 계좌 이체)는 지출·수입에서 뺀다.
   * 미분류는 한 줄로 합치면 지출과 입금이 상쇄되어 지출이 사라진다 — 그래서 둘로 나눈다:
   * 음수이거나 취소(환불)면 «미분류»(지출), 그 밖의 양수는 «미분류 수입».
   */
  async monthlyReport(month: string, book?: string): Promise<MonthlyReport> {
    const { start, end } = kstMonthRange(month);
    const uncategorizedKind = sql<'expense' | 'income' | null>`case when ${transactions.categoryId} is null then
      (case when ${transactions.amount} < 0 or ${transactions.isCancel} then 'expense' else 'income' end) end`;
    const rows = await this.db
      .select({
        categoryId: transactions.categoryId,
        name: categories.name,
        kind: categories.kind,
        uncategorizedKind,
        total: sql<number>`sum(${transactions.amount})::bigint`.mapWith(Number),
        count: sql<number>`count(*)::int`.mapWith(Number),
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end), isNull(transactions.missingSince), book ? eq(accounts.book, book) : undefined))
      .groupBy(transactions.categoryId, categories.name, categories.kind, uncategorizedKind);

    const byCategory: CategoryTotal[] = rows
      .map((r) => {
        const kind = r.kind ?? r.uncategorizedKind;
        const name = r.name ?? (kind === 'income' ? '미분류 수입' : '미분류');
        return { categoryId: r.categoryId, name, kind, total: r.total, count: r.count };
      })
      .sort((a, b) => a.total - b.total);
    const sumOf = (kind: CategoryTotal['kind']) => byCategory.filter((c) => c.kind === kind).reduce((s, c) => s + c.total, 0);
    return { month, expense: sumOf('expense'), income: sumOf('income'), byCategory };
  }
}
