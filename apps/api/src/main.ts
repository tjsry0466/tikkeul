import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { migrateAndSeed } from './db/migrate';
import { createDb } from './db/db';

async function bootstrap() {
  // 기동할 때 마이그레이션을 먼저 돌린다 — 사용자 한 명·파드 하나라 경쟁이 없다.
  const m = createDb(process.env.DATABASE_URL ?? '');
  await migrateAndSeed(m.db);
  await m.close();

  // 요청 본문(비밀번호·거래 행)을 로그에 남기지 않는다: Nest 기본 로거는 본문을 찍지 않고, 요청 로깅 미들웨어도 달지 않는다.
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000));
}
bootstrap();
