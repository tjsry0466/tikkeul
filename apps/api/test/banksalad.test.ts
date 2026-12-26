import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { AppModule } from '../src/app.module';
import { createDb } from '../src/db/db';
import { migrateAndSeed } from '../src/db/migrate';

type Row = [date: string, time: string, type: string, major: string, merchant: string, amount: number, account: string];
type Flow = [name: string, amount: number];

const CARD = '[TEST] 신용카드';
const BANK = '[TEST] 통장';

/** 뱅크샐러드 내보내기와 같은 모양의 합성 엑셀. */
function workbook(rows: Row[], income: Flow[], expense: Flow[]): Buffer {
  const wb = XLSX.utils.book_new();
  const flow = ([name, v]: Flow): (string | number)[] => ['', name, v, v, v];
  const status: (string | number)[][] = [
    ['', '항목', '총계', '월평균', '2026-11'],
    ...income.map(flow),
    flow(['월수입 총계', 0]),
    ...expense.map(flow),
    flow(['월지출 총계', 0]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(status), '뱅샐현황');
  const header = ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'];
  const body = rows.map(([d, t, type, major, m, a, acc]) => [d, t, type, major, '미분류', m, a, 'KRW', acc, '']);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...body]), '가계부 내역');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

async function zip(xlsx: Buffer, password: string): Promise<Buffer> {
  const w = new ZipWriter(new Uint8ArrayWriter(), { password, zipCrypto: true, useWebWorkers: false });
  await w.add('a.xlsx', new Uint8ArrayReader(new Uint8Array(xlsx)));
  return Buffer.from(await w.close());
}

const base: Row[] = [
  ['2026-11-01', '09:00', '지출', '교통', '[TEST] 첫날', -1000, CARD],
  ['2026-11-03', '14:03', '지출', '카페/간식', '[TEST] 커피', -4500, CARD],
  ['2026-11-03', '14:03', '지출', '카페/간식', '[TEST] 커피', -4500, CARD],
  ['2026-11-05', '10:00', '지출', '온라인쇼핑', '[TEST] 쇼핑', -30000, CARD],
  ['2026-11-06', '10:00', '지출', '생활', '[TEST] 환불', 8700, CARD],
  ['2026-11-10', '00:00', '이체', '카드대금', '[TEST] 카드값', -40000, BANK],
  ['2026-11-11', '00:00', '이체', '처음보는이체', '[TEST] 누구', -5000, BANK],
  ['2026-11-25', '09:00', '수입', '금융수입', '[TEST] 이자', 100, BANK],
];
// 시트는 환불이 더 큰 «생활»을 부호 없이 적는다.
const income: Flow[] = [['금융수입', 100]];
const expense: Flow[] = [['교통', -1000], ['카페/간식', -9000], ['온라인쇼핑', -30000], ['생활', 8700]];

describe('뱅크샐러드 내보내기 (HTTP + 실제 Postgres)', () => {
  let app: INestApplication;
  const upload = (file: Buffer, name = 'a.xlsx', password = '') =>
    request(app.getHttpServer()).post('/api/imports').field('password', password).attach('file', file, name);
  const report = async () => (await request(app.getHttpServer()).get('/api/reports/monthly?month=2026-11')).body;

  beforeAll(async () => {
    const { db, close } = createDb(process.env.DATABASE_URL ?? '');
    await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
    await migrateAndSeed(db);
    await close();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('암호 zip: 비밀번호가 없거나 틀리면 400', async () => {
    const z = await zip(workbook(base, income, expense), '1234');
    const none = await upload(z, 'a.zip');
    expect([none.status, none.body.message]).toEqual([400, '비밀번호가 걸린 파일입니다. 비밀번호를 함께 보내 주세요.']);
    const wrong = await upload(z, 'a.zip', '9999');
    expect([wrong.status, wrong.body.message]).toEqual([400, '비밀번호가 맞지 않습니다.']);
  });

  it('암호 zip 을 결제수단 없이 올리면 계좌가 생기고 월 대조가 맞는다', async () => {
    const res = await upload(await zip(workbook(base, income, expense), '1234'), 'a.zip', '1234');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ parserKey: 'banksalad-v1', rowCount: 8, insertedCount: 8, missingCount: 0 });
    expect(res.body.monthlyChecks).toEqual([{ month: '2026-11', checked: 5, mismatched: [] }]);
    const accounts = (await request(app.getHttpServer()).get('/api/accounts')).body as { name: string; kind: string }[];
    expect(accounts.map((a) => [a.name, a.kind])).toEqual([[CARD, 'credit_card'], [BANK, 'bank']]);
  });

  it('카드대금과 처음 보는 이체는 지출에 들어가지 않는다', async () => {
    const r = await report();
    expect(r.expense).toBe(-1000 - 9000 - 30000 + 8700);
    expect(r.income).toBe(100);
    expect(r.byCategory.find((c: { name: string }) => c.name === '미확인 이체').total).toBe(-5000);
  });

  it('시트 합계와 다르면 어긋난 분류를 알려 준다', async () => {
    const res = await upload(workbook(base, income, [['교통', -999], ...expense.slice(1)]));
    expect(res.body).toMatchObject({ insertedCount: 0, duplicateCount: 8 });
    expect(res.body.monthlyChecks[0].mismatched).toEqual(['지출/교통']);
  });

  it('새 파일에서 사라진 거래는 합계에서 빠지고, 첫날 거래는 남고, 다시 나오면 돌아온다', async () => {
    const without = base.filter((r) => r[4] !== '[TEST] 쇼핑' && r[4] !== '[TEST] 첫날');
    const first: Row = ['2026-11-01', '23:00', '지출', '교통', '[TEST] 첫날 밤', -500, CARD];
    const gone = await upload(workbook([first, ...without], income, expense));
    expect(gone.body).toMatchObject({ insertedCount: 1, missingCount: 1 });
    expect((await report()).expense).toBe(-1000 - 500 - 9000 + 8700);
    const back = await upload(workbook([first, ...base], income, expense));
    expect(back.body).toMatchObject({ insertedCount: 0, missingCount: 0 });
    expect((await report()).expense).toBe(-1000 - 500 - 9000 - 30000 + 8700);
  });

  it('옛 파일을 나중에 올리거나 결제수단이 통째로 빠지면 아무것도 빼지 않는다', async () => {
    const before = await report();
    const old = await upload(workbook(base.slice(0, 2), income, expense));
    expect(old.body.missingCount).toBe(0);
    const unlinked = await upload(workbook(base.filter((r) => r[6] === BANK), income, expense));
    expect(unlinked.body.missingCount).toBe(0);
    expect((await report()).expense).toBe(before.expense);
  });

  it('손 분류 > 규칙 > 뱅크샐러드 분류, 규칙을 지우면 뱅크샐러드 분류로 돌아간다', async () => {
    const http = request(app.getHttpServer());
    const cats = (await http.get('/api/categories')).body as { id: number; name: string }[];
    const id = (n: string) => cats.find((c) => c.name === n)!.id;
    const names = async () =>
      ((await http.get('/api/transactions?month=2026-11')).body as { id: number; merchantRaw: string; categoryName: string }[])
        .filter((t) => t.merchantRaw === '[TEST] 커피');
    const [one] = await names();
    await http.patch(`/api/transactions/${one.id}/category`).send({ categoryId: id('기타 지출') });
    const rule = (await http.post('/api/rules').send({ pattern: '커피', categoryId: id('식비') })).body.rule;
    expect((await names()).map((t) => t.categoryName).sort()).toEqual(['기타 지출', '식비']);
    await http.delete(`/api/rules/${rule.id}`);
    expect((await names()).map((t) => t.categoryName).sort()).toEqual(['기타 지출', '카페·간식']);
  });

  it('계좌를 다른 장부로 옮기면 합계가 갈리고 장부 조건 규칙이 적용된다', async () => {
    const http = request(app.getHttpServer());
    const cats = (await http.get('/api/categories')).body as { id: number; name: string }[];
    const accounts = (await http.get('/api/accounts')).body as { id: number; name: string }[];
    const bank = accounts.find((a) => a.name === BANK)!;
    const all = await report();
    await http.post('/api/rules').send({ pattern: '누구', categoryId: cats.find((c) => c.name === '사업비')!.id, book: '사이드', direction: 'out' });
    expect((await report()).expense).toBe(all.expense);
    await http.patch(`/api/accounts/${bank.id}/book`).send({ book: '사이드' });
    const of = async (b: string) => (await http.get('/api/reports/monthly').query({ month: '2026-11', book: b })).body;
    expect((await of('개인')).expense).toBe(all.expense);
    expect((await of('개인')).income).toBe(0);
    expect(await of('사이드')).toMatchObject({ expense: -5000, income: 100 });
  });

  it('다른 장부로 보낸 돈은 짝을 찾아 보낸 쪽 수입에서 빼고, 짝이 없는 같은 이체는 그대로 둔다', async () => {
    const http = request(app.getHttpServer());
    const cats = (await http.get('/api/categories')).body as { id: number; name: string }[];
    const side = cats.find((c) => c.name === '부수입')!.id;
    await http.post('/api/rules').send({ pattern: '나', categoryId: side, counterBook: '사이드', priority: 95 });
    await http.post('/api/rules').send({ pattern: '나', categoryId: side, book: '사이드', counterBook: '개인', priority: 95 });
    const moved: Row[] = [
      ['2026-10-05', '10:00', '이체', '내계좌이체', '[TEST] 나', -7000, CARD],
      ['2026-10-05', '10:01', '이체', '내계좌이체', '[TEST] 나', 7000, BANK],
      ['2026-10-06', '10:00', '이체', '내계좌이체', '[TEST] 나', -9000, CARD],
    ];
    await upload(workbook(moved, [], []));
    const of = async (b: string) => (await http.get('/api/reports/monthly').query({ month: '2026-10', book: b })).body;
    expect((await of('개인')).income).toBe(-7000);
    expect((await of('사이드')).income).toBe(7000);
  });
});
