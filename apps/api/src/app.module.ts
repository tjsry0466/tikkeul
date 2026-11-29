import { Global, Module, OnApplicationShutdown } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'node:path';
import { createDb, DB } from './db/db';
import { ImportController } from './import/import.controller';
import { ImportService } from './import/import.service';
import { ALL_PARSERS } from './import/parsers';
import { STATEMENT_PARSERS } from './import/parsers/statement-parser';
import { LedgerController } from './ledger/ledger.controller';
import { LedgerService } from './ledger/ledger.service';

const conn = createDb(process.env.DATABASE_URL ?? '');

@Global()
@Module({
  imports: [
    // 빌드한 PWA(apps/web/dist)를 같은 서버에서 내보낸다 — 컨테이너 하나로 끝난다.
    ServeStaticModule.forRoot({
      rootPath: process.env.WEB_DIST ?? join(__dirname, '../../web/dist'),
      exclude: ['/api/{*path}'],
    }),
  ],
  controllers: [ImportController, LedgerController],
  providers: [
    { provide: DB, useValue: conn.db },
    { provide: STATEMENT_PARSERS, useValue: ALL_PARSERS },
    ImportService,
    LedgerService,
  ],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await conn.close();
  }
}
