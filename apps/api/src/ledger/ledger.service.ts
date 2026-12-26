import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql } from 'drizzle-orm';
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
      .select({ id: transactions.id, merchant: transactions.merchantRaw, categoryId: transactions.categoryId, sourceCategory: transactions.sourceCategory })
      .from(transactions)
      .where(or(isNull(transactions.categorySource), ne(transactions.categorySource, 'manual')));
    const idByName = new Map((await this.listCategories()).map((c) => [c.name, c.id]));
    let updated = 0;
    for (const r of rows) {
      const byRule = matchCategory(r.merchant, rules);
      const next = byRule ?? idByName.get(sourceCategoryName(r.sourceCategory) ?? '') ?? null;
      if (next === r.categoryId) continue;
      await this.db
        .update(transactions)
        .set({ categoryId: next, categorySource: byRule ? 'rule' : next ? 'source' : null })
        .where(eq(transactions.id, r.id));
      updated++;
    }
    return updated;
  }

  listTransactions(month: string) {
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
      .where(and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end), isNull(transactions.missingSince)))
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
      .where(and(eq(categoryRules.pattern, pattern), eq(categoryRules.matchType, 'contains')));
    if (!existing) return this.createRule({ pattern, matchType: 'contains', categoryId, priority: 0 });
    await this.db.update(categoryRules).set({ categoryId }).where(eq(categoryRules.id, existing.id));
    await this.reapplyRules();
  }

  /**
   * 월 합계. transfer(카드대금·내 계좌 이체)는 지출·수입에서 뺀다.
   * 미분류는 한 줄로 합치면 지출과 입금이 상쇄되어 지출이 사라진다 — 그래서 둘로 나눈다:
   * 음수이거나 취소(환불)면 «미분류»(지출), 그 밖의 양수는 «미분류 수입».
   */
  async monthlyReport(month: string): Promise<MonthlyReport> {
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
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end), isNull(transactions.missingSince)))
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
