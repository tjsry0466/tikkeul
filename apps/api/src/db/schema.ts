import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const accountKind = pgEnum('account_kind', ['credit_card', 'check_card', 'bank', 'other']);
export const categoryKind = pgEnum('category_kind', ['expense', 'income', 'transfer']);
export const matchType = pgEnum('match_type', ['contains', 'regex']);
export const ruleDirection = pgEnum('rule_direction', ['in', 'out']);
export const categorySource = pgEnum('category_source', ['rule', 'manual', 'source']);

/** 결제수단 — 카드 한 장·통장 하나. */
export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  kind: accountKind('kind').notNull(),
  institution: text('institution').notNull(),
  /** 장부 이름. 월 합계는 장부마다 따로 낸다(개인 돈과 사이드 프로젝트 돈을 섞지 않는다). */
  book: text('book').notNull().default('개인'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 파일 하나를 한 번 넣은 기록. 원본 파일은 저장하지 않고 sha256 만 남긴다. */
export const importBatches = pgTable(
  'import_batches',
  {
    id: serial('id').primaryKey(),
    /** 결제수단이 여러 개 섞인 파일(뱅크샐러드)은 null. */
    accountId: integer('account_id').references(() => accounts.id),
    parserKey: text('parser_key').notNull(),
    fileName: text('file_name').notNull(),
    fileSha256: text('file_sha256').notNull(),
    rowCount: integer('row_count').notNull(),
    insertedCount: integer('inserted_count').notNull(),
    parsedTotal: bigint('parsed_total', { mode: 'number' }).notNull(),
    statementTotal: bigint('statement_total', { mode: 'number' }),
    periodStart: date('period_start'),
    periodEnd: date('period_end'),
    importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('import_batches_account_file_uq').on(t.accountId, t.fileSha256)],
);

/** 분류. kind=transfer(카드대금·내 계좌 이체)는 지출·수입 합계에서 빠진다. */
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  kind: categoryKind('kind').notNull(),
  parentId: integer('parent_id'),
});

/** 가맹점명 → 분류 규칙. priority 가 큰 규칙이 먼저 맞는다. 조건 열은 비어 있으면 따지지 않는다. */
export const categoryRules = pgTable('category_rules', {
  id: serial('id').primaryKey(),
  pattern: text('pattern').notNull(),
  matchType: matchType('match_type').notNull().default('contains'),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  priority: integer('priority').notNull().default(0),
  direction: ruleDirection('direction'),
  /** 부호를 뗀 금액의 범위(양 끝 포함). */
  minAmount: bigint('min_amount', { mode: 'number' }),
  maxAmount: bigint('max_amount', { mode: 'number' }),
  book: text('book'),
  /** 원본 분류가 이 말로 시작할 때만. 예: '이체/' */
  sourcePrefix: text('source_prefix'),
  /** 이 장부의 계좌와 주고받은 이체일 때만(같은 금액·반대 방향이 10분 안에 있는 거래). */
  counterBook: text('counter_book'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 거래 1건. amount 는 원 단위 정수, 나간 돈은 음수·들어온 돈은 양수. */
export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    accountId: integer('account_id').notNull().references(() => accounts.id),
    importBatchId: integer('import_batch_id').notNull().references(() => importBatches.id),
    sourceRow: integer('source_row').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    merchantRaw: text('merchant_raw').notNull(),
    memo: text('memo'),
    approvalNo: text('approval_no'),
    installmentMonths: integer('installment_months'),
    isCancel: boolean('is_cancel').notNull().default(false),
    categoryId: integer('category_id').references(() => categories.id),
    categorySource: categorySource('category_source'),
    /** 원본 서비스가 붙인 분류('지출/식비'). 규칙도 손 분류도 없을 때 쓴다. */
    sourceCategory: text('source_category'),
    /** 나중에 받은 같은 기간 파일에서 이 거래가 사라진 때. 값이 있으면 목록·합계에서 뺀다. */
    missingSince: timestamp('missing_since', { withTimezone: true }),
    dedupeKey: text('dedupe_key').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('transactions_occurred_at_idx').on(t.occurredAt)],
);
