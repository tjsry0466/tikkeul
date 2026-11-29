import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { createDb } from '../src/db/db';
import { migrateAndSeed } from '../src/db/migrate';
import { importBatches, transactions } from '../src/db/schema';
import { STATEMENT_PARSERS, StatementParser } from '../src/import/parsers/statement-parser';
import { SampleCardParser } from './sample-card.parser';

const fx = (name: string): Buffer => readFileSync(join(__dirname, 'fixtures', name));

interface Category {
  id: number;
  name: string;
}

describe('가져오기 → 분류 → 월 합계 (HTTP + 실제 Postgres)', () => {
  let app: INestApplication;
  let cardId: number;
  let bankId: number;
  let categoriesByName: Map<string, number>;

  beforeAll(async () => {
    const { db, close } = createDb(process.env.DATABASE_URL ?? '');
    await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
    await migrateAndSeed(db);
    await close();

    const parsers: StatementParser[] = [new SampleCardParser()];
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STATEMENT_PARSERS)
      .useValue(parsers)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    const http = request(app.getHttpServer());
    cardId = (await http.post('/api/accounts').send({ name: '[TEST] 카드', kind: 'credit_card', institution: 'test' })).body.id;
    bankId = (await http.post('/api/accounts').send({ name: '[TEST] 통장', kind: 'bank', institution: 'test' })).body.id;
    const cats: Category[] = (await http.get('/api/categories')).body;
    categoriesByName = new Map(cats.map((c) => [c.name, c.id]));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('비밀번호가 틀리면 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/imports')
      .field('accountId', String(cardId))
      .field('password', 'wrong')
      .attach('file', fx('sample-card-encrypted.xlsx'), 'x.xlsx');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('비밀번호가 맞지 않습니다.');
  });

  it('암호 xlsx 를 비밀번호와 함께 올리면 5건이 들어가고 합계가 명세서와 맞는다', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/imports')
      .field('accountId', String(cardId))
      .field('password', '900101')
      .attach('file', fx('sample-card-encrypted.xlsx'), '카드_11월.xlsx');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      parserKey: 'sample-card-v1',
      rowCount: 5,
      insertedCount: 5,
      duplicateCount: 0,
      parsedTotal: -10450,
      statementTotal: -10450,
      totalMatches: true,
      periodStart: '2026-11-03',
      periodEnd: '2026-11-08',
    });
  });

  it('같은 파일을 다시 올리면 409', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/imports')
      .field('accountId', String(cardId))
      .field('password', '900101')
      .attach('file', fx('sample-card-encrypted.xlsx'), '카드_11월.xlsx');
    expect(res.status).toBe(409);
  });

  it('기간이 겹치는 다른 파일(HTML .xls)은 새 거래 1건만 들어간다', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/imports')
      .field('accountId', String(cardId))
      .attach('file', fx('sample-card-html.xls'), 'card.xls');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ rowCount: 6, insertedCount: 1, duplicateCount: 5 });
  });

  it('파서가 없는 양식은 400 과 표 미리보기', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/imports')
      .field('accountId', String(bankId))
      .attach('file', fx('sample-bank.csv'), 'bank.csv');
    expect(res.status).toBe(400);
    expect(res.body.preview[0]).toEqual(['거래일시', '적요', '출금액', '입금액', '잔액']);
  });

  it('규칙을 만들면 기존 거래에 바로 적용되고, 손으로 고친 분류는 덮지 않는다', async () => {
    const http = request(app.getHttpServer());
    const txs = (await http.get('/api/transactions?month=2026-11')).body as { id: number; merchantRaw: string }[];
    expect(txs).toHaveLength(6);
    const subway = txs.find((t) => t.merchantRaw === '서울교통공사')!;
    // 지하철을 손으로 '기타 지출'로 정한 뒤, 같은 가맹점을 '교통'으로 보내는 규칙을 만든다.
    await http.patch(`/api/transactions/${subway.id}/category`).send({ categoryId: categoriesByName.get('기타 지출') });
    const cafe = await http.post('/api/rules').send({ pattern: '스타벅스', categoryId: categoriesByName.get('카페·간식') });
    expect(cafe.body.updated).toBe(2);
    const transit = await http.post('/api/rules').send({ pattern: '교통공사', categoryId: categoriesByName.get('교통') });
    expect(transit.body.updated).toBe(0);
  });

  it('같은 가맹점 분류를 두 번 고치면 마지막 분류가 다른 거래에도 반영되고 규칙은 하나만 남는다', async () => {
    const http = request(app.getHttpServer());
    const before = (await http.get('/api/transactions?month=2026-11')).body as { id: number; merchantRaw: string }[];
    const [a] = before.filter((t) => t.merchantRaw === '스타벅스 광화문');
    await http.patch(`/api/transactions/${a.id}/category`).send({ categoryId: categoriesByName.get('기타 지출'), saveRule: true });
    await http.patch(`/api/transactions/${a.id}/category`).send({ categoryId: categoriesByName.get('카페·간식'), saveRule: true });

    const after = (await http.get('/api/transactions?month=2026-11')).body as { id: number; merchantRaw: string; categoryName: string }[];
    const b = after.find((t) => t.merchantRaw === '스타벅스 광화문' && t.id !== a.id)!;
    expect(b.categoryName).toBe('카페·간식');
    const rules = (await http.get('/api/rules')).body as { pattern: string }[];
    expect(rules.filter((r) => r.pattern === '스타벅스 광화문')).toHaveLength(1);
  });

  it('월 합계: 취소는 상쇄되고, transfer 분류는 지출에서 빠진다', async () => {
    const http = request(app.getHttpServer());
    const txs = (await http.get('/api/transactions?month=2026-11')).body as { id: number; merchantRaw: string }[];
    const gs = txs.find((t) => t.merchantRaw === 'GS25 역삼')!;
    await http.patch(`/api/transactions/${gs.id}/category`).send({ categoryId: categoriesByName.get('카드대금') });

    const report = (await http.get('/api/reports/monthly?month=2026-11')).body;
    // 스타벅스 -9000 + 지하철 -1450 + 쿠팡(-30000 +30000) = -10450, GS25 -2000 은 transfer 라 제외
    expect(report.expense).toBe(-10450);
    expect(report.income).toBe(0);
    const cafe = report.byCategory.find((c: { name: string }) => c.name === '카페·간식');
    expect(cafe).toMatchObject({ total: -9000, count: 2 });
  });

  it('미분류 입금은 미분류 지출과 상쇄되지 않고 «미분류 수입»으로 따로 잡힌다', async () => {
    const { db, close } = createDb(process.env.DATABASE_URL ?? '');
    const [batch] = await db.select().from(importBatches).limit(1);
    const deposit: typeof transactions.$inferInsert = {
      accountId: cardId,
      importBatchId: batch.id,
      sourceRow: 0,
      occurredAt: new Date('2026-11-20T03:00:00Z'),
      amount: 50000,
      merchantRaw: '[TEST] 입금',
      isCancel: false,
      dedupeKey: 'test-deposit',
    };
    const spend: typeof transactions.$inferInsert = {
      ...deposit,
      amount: -7000,
      merchantRaw: '[TEST] 미분류 지출',
      dedupeKey: 'test-uncategorized-spend',
    };
    await db.insert(transactions).values([deposit, spend]);
    await close();

    const report = (await request(app.getHttpServer()).get('/api/reports/monthly?month=2026-11')).body;
    expect(report.expense).toBe(-17450);
    expect(report.income).toBe(50000);
    expect(report.byCategory.find((c: { name: string }) => c.name === '미분류 수입')).toMatchObject({ total: 50000, count: 1 });
  });
});
